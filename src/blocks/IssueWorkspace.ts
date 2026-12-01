import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Input, Select } from "../FormControls.ts"
import { sx } from "../Sx.ts"
import { Detail, DetailEvents } from "../kit/Detail.ts"
import { Edit, Item, ItemAction, Outcome, Property, ValueView } from "../kit/Property.ts"
import { Prose } from "../kit/Prose.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { WorkspaceFrame, workspace } from "./WorkspaceFrame.ts"

const Message = UiSchema.TaggedEnum({
	Searched: { query: Schema.String },
	Filtered: { status: Schema.String },
	Opened: { id: Schema.String },
	Edited: Edit.fields,
	Acted: { item: Schema.String, action: Schema.String },
})

const styles = stylex.create({
	filters: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md },
	withStatus: { gridTemplateColumns: "minmax(0, 1fr) minmax(7rem, max-content)" },
	list: { display: "grid", gap: space.px, listStyle: "none", padding: space.xs, margin: 0, borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: radius.lg, backgroundColor: color.panel, boxShadow: shadow.sm },
	item: {},
	row: {
		display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: space.md,
		inlineSize: "100%", minHeight: 48, padding: `${space.sm} ${space.md}`,
		borderWidth: 0, borderRadius: radius.md, textAlign: "start", color: color.fg, fontFamily: "inherit", fontSize: font.base,
		cursor: "pointer", backgroundColor: { default: "transparent", ":hover": color.hover },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outlineWidth: { default: 0, ":focus-visible": 2 }, outlineStyle: "solid", outlineColor: color.focusRing, outlineOffset: -2,
	},
	selected: { backgroundColor: { default: color.selected, ":hover": color.selected } },
	key: { color: color.faint, fontSize: font.xs, fontFamily: font.mono, fontVariantNumeric: "tabular-nums" },
	name: { display: "grid", gap: space.px, minWidth: 0, overflowWrap: "anywhere" },
})

/** An issue list and editor. Apply requested edits to the supplied records or return a refusal in outcomes. */
export const IssueWorkspace = Html.component({
	name: "IssueWorkspace",
	props: Schema.Struct({
		workspace: Schema.String,
		issues: Schema.Array(Item),
		properties: Schema.Array(Property),
		/** Key of the select property to show in the list and use for filtering. */
		statusKey: Schema.optional(Schema.String),
		descriptions: Schema.optional(Schema.Record(Schema.String, Schema.String)),
		outcomes: Schema.optional(Schema.Array(Outcome)),
		actions: Schema.optional(Schema.Array(ItemAction)),
		readOnly: Schema.optional(Schema.String),
	}),
	model: Schema.Struct({ query: Schema.String, status: Schema.String, selected: Schema.NullOr(Schema.String) }),
	message: Message,
	events: DetailEvents,
}).make({
	init: () => ({ query: "", status: "", selected: null }),
	update: {
		Searched: ($, { query }) => $.evolve({ query }),
		Filtered: ($, { status }) => $.evolve({ status }),
		Opened: ($, { id }) => $.evolve({ selected: id }),
		Edited: ($, { request, item, key, value }) => $.emit(DetailEvents.RequestedEdit({ request, item, key, value })),
		Acted: ($, { item, action }) => $.emit(DetailEvents.RequestedAction({ item, action })),
	},
	view: (h, model) => {
		const { issues, properties, descriptions, outcomes, readOnly } = h.props
		const statusKey = h.props.statusKey ?? "status"
		const status = properties.find(({ key }) => key === statusKey)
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
				h.p.attrs(sx(workspace.muted)).children(`${visible.length} ${visible.length === 1 ? "issue" : "issues"}`),
				visible.length === 0 ? h.p.attrs(sx(workspace.muted)).children("No issues match these filters.") :
					h.ul.attrs({ "aria-label": "Issues", ...sx(styles.list) }).children(visible.map((item) =>
						h.li.key(item.id).attrs(sx(styles.item)).children(
							h.button.attrs({ type: "button", "aria-pressed": String(selected?.id === item.id), ...sx(styles.row, selected?.id === item.id && styles.selected) })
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
					props: { item: selected, properties, outcomes, readOnly, actions: h.props.actions, titleEditable: readOnly === undefined, trail: selected.prefix ? [selected.prefix] : [] },
					slots: { body: Prose(h, descriptions?.[selected.id] ?? "") },
					onEmit: { RequestedEdit: ({ request, item, key, value }) => Message.Edited({ request, item, key, value }), RequestedAction: ({ item, action }) => Message.Acted({ item, action }) },
				}),
			),
		))
	},
})
