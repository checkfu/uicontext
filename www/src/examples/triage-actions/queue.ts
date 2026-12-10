import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../../src/ContextMenu.ts"
import type { Property } from "../../../../src/domain/Record.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, state, stroke, weight } from "../../../../src/tokens.stylex.ts"
import { TriageActions } from "../../../../src/TriageActions.ts"
import { type TriageAction, TriagePanel, triageMenu, triagePicked } from "../../../../src/TriageActions.core.ts"

// A triage queue: right-click a row (or long-press it) for the same decisions as the buttons.
// Accept sets where the issue lands; Mark as duplicate shows the two side by side before it closes one.

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "backlog", label: "Backlog" }, { value: "doing", label: "In progress" }] },
	{ key: "priority", label: "Priority", kind: "select", empty: "No priority", options: [{ value: "urgent", label: "Urgent" }, { value: "high", label: "High" }, { value: "low", label: "Low" }] },
	{ key: "owner", label: "Owner", kind: "person", empty: "No owner", options: [{ value: "ines", label: "Ines" }, { value: "tomas", label: "Tomás" }] },
]

const queue = [
	{ id: "LAB-148", title: "Export drops the last row", meta: "Reported by Ines · 2 hours ago" },
	{ id: "LAB-151", title: "CSV export misses the final line", meta: "From support · 40 minutes ago" },
	{ id: "LAB-152", title: "Dark mode flashes white on load", meta: "Reported by Tomás · yesterday" },
] as const

// the app's own search finds the original; here, the older issue about the same export
const originalOf: Readonly<Record<string, string>> = { "LAB-151": "LAB-148", "LAB-148": "LAB-151", "LAB-152": "LAB-148" }

const names: Readonly<Record<TriageAction, string>> = { accept: "Accept", decline: "Decline", duplicate: "Mark as duplicate", snooze: "Snooze" }

const styles = stylex.create({
	page: { display: "grid", gap: space.md },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	focus: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, minWidth: 0 },
	list: { display: "grid", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden" },
	row: {
		display: "grid", gap: space.xxs, paddingBlock: space.sm, paddingInline: space.md, cursor: "default", textAlign: "start",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, borderWidth: 0, borderBlockStartWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		color: color.fg, font: "inherit",
	},
	first: { borderBlockStartWidth: 0 },
	picked: { backgroundColor: color.selected },
	id: { color: color.faint, fontVariantNumeric: "tabular-nums", marginInlineEnd: space.sm },
	title: { fontSize: font.sm, fontWeight: weight.medium },
	meta: { fontSize: font.xs, color: color.muted },
	result: { margin: 0, fontSize: font.sm, color: color.muted },
	gone: { opacity: state.disabled },
})

const Message = UiSchema.TaggedEnum({
	Focused: { id: Schema.String },
	Opened: { panel: Schema.NullOr(TriagePanel) },
	ChangedMenu: { menu: ContextMenuState },
	PickedFromMenu: { id: Schema.String, action: Schema.String },
	FoundOriginal: {},
	Said: { text: Schema.String, done: Schema.Boolean },
})
type Message = typeof Message.Type

export const TriageQueue = Html.component({
	name: "TriageQueueExample",
	model: Schema.Struct({
		focus: Schema.String,
		open: Schema.NullOr(TriagePanel),
		original: Schema.NullOr(Schema.String),
		menu: ContextMenuState,
		done: Schema.Array(Schema.String),
		said: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({ focus: "LAB-151", open: null, original: null, menu: contextMenuClosed, done: [], said: "Three issues waiting" }),
	update: {
		Focused: ($, { id }) => $.evolve({ focus: id, open: null, original: null }),
		Opened: ($, { panel }) => $.evolve({ open: panel }),
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		PickedFromMenu: ($, { id, action }) => {
			const picked = triagePicked(action)
			if (picked === undefined) return $.model
			return picked === "duplicate" ? $.evolve({ focus: id, original: originalOf[id] ?? null, open: "duplicate" }) : $.evolve({ focus: id, original: null, open: picked })
		},
		FoundOriginal: ($) => $.evolve({ original: originalOf[$.model.focus] ?? null, open: "duplicate" }),
		Said: ($, { text, done }) => $.evolve({ said: text, done: (all) => (done ? [...all, $.model.focus] : all), open: null }),
	},
	view: (h, model) => {
		const issue = queue.find((i) => i.id === model.focus) ?? queue[0]
		const original = model.original === null ? null : (queue.find((i) => i.id === model.original) ?? null)
		const props = {
			subject: `${issue.id} ${issue.title}`,
			meta: issue.meta,
			open: model.open,
			fields,
			values: { status: "todo" },
			duplicateOf: original === null ? null : { id: original.id, subject: `${original.id} ${original.title}`, meta: original.meta },
		}
		return h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.head)).children(
				h.p.attrs(sx(styles.focus)).children(h.span.attrs(sx(styles.id)).children(issue.id), issue.title),
				TriageActions(h, {
					key: "triage",
					props,
					onEmit: {
						RequestedPanel: ({ panel }) => Message.Opened({ panel }),
						Accepted: ({ values }) => Message.Said({ text: `Accepted ${issue.id}: ${fields.map((f) => f.options?.find((o) => o.value === values[f.key])?.label ?? f.empty).join(", ")}`, done: true }),
						Declined: () => Message.Said({ text: `Declined ${issue.id}`, done: true }),
						RequestedDuplicate: () => Message.FoundOriginal(),
						MarkedDuplicate: ({ of }) => Message.Said({ text: `${issue.id} closed as a duplicate of ${of}`, done: true }),
						Snoozed: () => Message.Said({ text: `Snoozed ${issue.id}`, done: false }),
						Unsnoozed: () => Message.Said({ text: `${issue.id} is back`, done: false }),
					},
				}),
			),
			ContextMenu(h, {
				state: model.menu,
				onStateChange: (menu) => Message.ChangedMenu({ menu }),
				entries: triageMenu({ ...props, subject: model.menu.target ?? issue.id }, (action) => names[action]),
				onSelect: (event, target) => (event._tag === "RequestedPick" && target !== null ? Message.PickedFromMenu({ id: target, action: event.value }) : undefined),
				view: (area) =>
					h.div.attrs({ role: "list", "aria-label": "Triage", ...sx(styles.list) }).children(
						...queue.map((row, i) =>
							area(h.div, row.id, [styles.row, i === 0 && styles.first, row.id === model.focus && styles.picked, model.done.includes(row.id) && styles.gone])
								.attrs({ role: "listitem", tabindex: "0", "aria-current": row.id === model.focus ? "true" : undefined })
								.on("click", Message.Focused({ id: row.id }))
								.children(
									h.span.attrs(sx(styles.title)).children(h.span.attrs(sx(styles.id)).children(row.id), row.title),
									h.span.attrs(sx(styles.meta)).children(row.meta),
								)
						),
					),
			}),
			h.p.attrs({ role: "status", ...sx(styles.result) }).children(model.said),
		)
	},
})

export const example = { title: "A queue with a right-click menu", order: 2, uses: "context-menu snooze-picker" }
