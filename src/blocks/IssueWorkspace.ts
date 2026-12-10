import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../domain/Outcome.ts"
import { Item, Property } from "../domain/Record.ts"
import { Input, Select } from "../FormControls.ts"
import { sx } from "../Sx.ts"
import { formatCount } from "../domain/Format.ts"
import { Detail, DetailEvents } from "../Detail.ts"
import { Edit, ItemAction, ValueView } from "../Property.ts"
import { Prose } from "../Prose.ts"
import { color, corner, density, elevation, font, motion, space, stroke, family } from "../tokens.stylex.ts"
import { WorkspaceFrame, workspace } from "./WorkspaceFrame.ts"
import { only } from "../Emit.ts"
import { localeSource } from "../Locale.ts"

const Message = /* @__PURE__ */ UiSchema.TaggedEnum({
	Searched: { query: Schema.String },
	Filtered: { status: Schema.String },
	Opened: { id: Schema.String },
	Edited: Edit.fields,
	Acted: { action: Schema.String, items: Schema.Array(Schema.String) },
})

const styles = stylex.create({
	filters: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md },
	withStatus: { gridTemplateColumns: "minmax(0, 1fr) minmax(7rem, max-content)" },
	list: { display: "grid", gap: space.px, listStyle: "none", padding: space.xs, margin: 0, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, boxShadow: elevation.card },
	item: {},
	row: {
		display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: space.md,
		inlineSize: "100%", minHeight: `calc(${density.row} + 12px)`, padding: `${space.sm} ${space.md}`,
		borderWidth: 0, borderRadius: corner.control, textAlign: "start", color: color.fg, fontFamily: "inherit", fontSize: font.base,
		cursor: "pointer", backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outlineWidth: { default: 0, ":focus-visible": 2 }, outlineStyle: "solid", outlineColor: color.focusRing, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	selected: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	key: { color: color.faint, fontSize: font.xs, fontFamily: family.mono, fontVariantNumeric: "tabular-nums" },
	name: { display: "grid", gap: space.px, minWidth: 0, overflowWrap: "anywhere" },
})

/** An issue list and editor. Apply requested edits to the supplied records or return a refusal in outcomes. */
export const IssueWorkspace = /* @__PURE__ */ Html.component({
	name: "IssueWorkspace",
	props: Schema.Struct({
		workspace: Schema.String,
		issues: Schema.Array(Item),
		fields: Schema.Array(Property),
		/** Key of the select field to show in the list and use for filtering. */
		statusKey: Schema.optional(Schema.String),
		descriptions: Schema.optional(Schema.Record(Schema.String, Schema.String)),
		outcomes: Schema.optional(Schema.Array(Outcome)),
		actions: Schema.optional(Schema.Array(ItemAction)),
		readOnly: Schema.optional(Schema.String),
	}),
	model: Schema.Struct({ query: Schema.String, status: Schema.String, selected: Schema.NullOr(Schema.String) }),
	message: Message,
	events: DetailEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ query: "", status: "", selected: null }),
	update: {
		Searched: ($, { query }) => $.evolve({ query }),
		Filtered: ($, { status }) => $.evolve({ status }),
		Opened: ($, { id }) => $.evolve({ selected: id }),
		Edited: ($, { request, item, key, value }) => $.emit(DetailEvents.RequestedEdit({ request, item, key, value })),
		Acted: ($, { action, items }) => $.emit(DetailEvents.RequestedAction({ action, items })),
	},
	view: (h, model) => {
		const { issues, fields, descriptions, outcomes, readOnly } = h.props
		const statusKey = h.props.statusKey ?? "status"
		const status = fields.find(({ key }) => key === statusKey)
		const options = status?.options
		const filter = options?.some(({ value }) => value === model.status) ? model.status : ""
		const query = model.query.trim().toLowerCase()
		const visible = issues.filter((item) =>
			`${item.prefix ?? ""} ${item.title}`.toLowerCase().includes(query) &&
			(filter === "" || item.values[statusKey] === filter),
		)
		const selected = visible.find(({ id }) => id === model.selected) ?? visible[0]
		return WorkspaceFrame(h, h.props.workspace, "Issues", h.div.attrs(sx(workspace.columns)).children(
			h.div.attrs(sx(workspace.pane)).children(
				h.div.attrs(sx(styles.filters, options !== undefined && styles.withStatus)).children(
					Input(h).attrs({ type: "search", "aria-label": "Search issues", placeholder: "Search issues…" })
						.value(model.query).on("input", ({ value }) => Message.Searched({ query: value })),
					options !== undefined && Select(h).attr("aria-label", "Filter issues by status").value(filter)
						.on("change", ({ value }) => Message.Filtered({ status: value }))
						.children(h.option.attr("value", "").children("All statuses"), options.map((option) =>
							h.option.key(option.value).attr("value", option.value).children(option.label),
						)),
				),
				h.p.attrs(sx(workspace.muted)).children(formatCount(visible.length, "issue")),
				visible.length === 0 ? h.p.attrs(sx(workspace.muted)).children("No issues match these filters.") :
					h.ul.attrs({ "aria-label": "Issues", ...sx(styles.list) }).children(visible.map((item) =>
						h.li.key(item.id).attrs(sx(styles.item)).children(
							h.button.attrs({ type: "button", "aria-pressed": `${selected?.id === item.id}`, ...sx(styles.row, selected?.id === item.id && styles.selected) })
								.on("click", Message.Opened({ id: item.id })).children(
									h.span.attrs(sx(styles.name)).children(item.prefix && h.span.attrs(sx(styles.key)).children(item.prefix), item.title),
									status !== undefined && ValueView(h, { property: status, value: item.values[statusKey] ?? null }),
								),
						),
					)),
			),
			h.div.attrs(sx(workspace.pane, workspace.secondary)).children(selected === undefined
				? h.p.attrs(sx(workspace.muted)).children("Select an issue to see its details.")
				: Detail(h, {
					key: selected.id,
					props: { record: selected, fields, outcomes, readOnly, actions: h.props.actions, titleEditable: readOnly === undefined, trail: selected.prefix ? [selected.prefix] : [] },
					slots: { body: Prose(h, descriptions?.[selected.id] ?? "") },
					onEmit: only({ RequestedEdit: ({ request, item, key, value }) => Message.Edited({ request, item, key, value }), RequestedAction: ({ action, items }) => Message.Acted({ action, items }) }),
				}),
			),
		))
	},
})
