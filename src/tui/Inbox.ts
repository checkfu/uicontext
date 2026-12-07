import { OpenTui, OpenTuiSubscription } from "@effect/ui-opentui"
import type { BoxRenderable } from "@opentui/core"
import { Effect, Queue, Schema, Stream } from "effect"
import { Mount, UiSchema } from "effect/ui"
import { relativeTime } from "../domain/Time.ts"
import {
	canDone,
	canRead,
	focusedRow,
	InboxCoreMessage,
	type InboxItem,
	InboxLogic,
	type InboxView,
	inboxRows,
	snoozed,
} from "../Inbox.core.ts"
import { hints, tone, windowAround } from "./tone.ts"

// The inbox in a terminal, as an issue list: the same rows, views and keys as the browser's. j and k
// (or the arrows) move, Enter opens, e marks done, u toggles read, s snoozes (a number picks when),
// z undoes, and v switches between All, Unread and Snoozed. The keys stay quiet while a text field
// elsewhere on screen has focus, so the inbox can share the screen with a composer.

/** Rows shown at once; the list keeps the highlighted one in view. */
const ROWS = 10

const VIEWS: ReadonlyArray<readonly [InboxView, string]> = [
	["all", "All"],
	["unread", "Unread"],
	["snoozed", "Snoozed"],
]

/** The terminal's own: Esc closes the snooze choices without one. */
export const InboxTuiMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedEscape: {},
	/** the list's width in cells, so titles can be cut to fit with "…" */
	MeasuredList: { width: Schema.Number },
})

/** Reports the list's width now and each time its layout changes size. */
const MeasureList = /* @__PURE__ */ Mount.makeStream("Inbox.MeasureList", {}, (node: BoxRenderable) =>
	Stream.callback<number>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const report = () => Queue.offerUnsafe(queue, node.width)
				report()
				node.onSizeChange = report
				return report
			}),
			() => Effect.sync(() => {
				node.onSizeChange = undefined
			}),
		),
	),
)

/** Cuts `text` to `width` cells, ending in "…" when it doesn't fit. */
const fit = (text: string, width: number) =>
	width <= 0 || text.length <= width ? text : `${text.slice(0, Math.max(0, width - 1)).trimEnd()}…`

const press = (key: string) => InboxCoreMessage.PressedKey({ key })

const nextView = (view: InboxView): InboxView => {
	const at = VIEWS.findIndex(([v]) => v === view)
	return VIEWS[(at + 1) % VIEWS.length]![0]
}

export const Inbox = OpenTui.component(InboxLogic, {
	message: InboxTuiMessage,
	model: Schema.Struct({ listWidth: Schema.Number }),
}).make({
	init: () => ({ listWidth: 0 }),
	update: {
		PressedEscape: ($) => ($.model.snoozing === null ? $.model : $.evolve({ snoozing: null })),
		MeasuredList: ($, { width }) => ($.model.listWidth === width ? $.model : $.evolve({ listWidth: width })),
	},
	subscriptions: ({ model, props }) => {
		const choices = props.snoozeChoices ?? []
		const snoozing = model.snoozing
		return [
			OpenTuiSubscription.shortcuts(
				snoozing !== null
					? [
							...choices.slice(0, 9).map((c, i) => ({
								key: String(i + 1),
								message: InboxCoreMessage.ClickedSnooze({ item: snoozing, until: c.until }),
							})),
							{ key: "escape", message: InboxTuiMessage.PressedEscape() },
						]
					: [
							{ key: "j", message: press("ArrowDown") },
							{ key: "down", message: press("ArrowDown") },
							{ key: "k", message: press("ArrowUp") },
							{ key: "up", message: press("ArrowUp") },
							{ key: "home", message: press("Home") },
							{ key: "end", message: press("End") },
							{ key: "return", message: press("Enter") },
							{ key: "e", message: press("e") },
							{ key: "u", message: press("u") },
							{ key: "s", message: press("s") },
							{ key: "z", message: press("z") },
							{ key: "v", message: InboxCoreMessage.PickedView({ view: nextView(model.view) }) },
						],
			),
		]
	},
	view: (h, model) => {
		const props = h.props
		const rows = inboxRows(props.items, model.view, props.now)
		const focusId = focusedRow(rows, model.focus)
		const focus = Math.max(0, rows.findIndex((r) => r.id === focusId))
		const { start, end } = windowAround(rows.length, focus, ROWS)
		const counts: Record<InboxView, number> = {
			all: 0,
			unread: inboxRows(props.items, "all", props.now).filter((i) => !i.read).length,
			snoozed: inboxRows(props.items, "snoozed", props.now).length,
		}
		const choices = props.snoozeChoices ?? []
		// IDs and times line up in columns: ENG-9 pads to ENG-12's width
		const idWidth = Math.max(0, ...rows.map((r) => r.prefix?.length ?? 0))
		const whenOf = (item: InboxItem) =>
			snoozed(item, props.now) && item.snoozedUntil !== undefined
				? `until ${relativeTime(item.snoozedUntil, props.now, props)}`
				: relativeTime(item.at, props.now, props)
		const shown = rows.slice(start, end)
		const whenWidth = Math.max(0, ...shown.map((r) => whenOf(r).length))
		const focused = rows[focus]

		const row = (item: InboxItem) => {
			const active = item.id === focusId
			const closed = item.closed !== undefined
			const fg = active ? tone.selectedFg : closed ? tone.muted : tone.fg
			const quiet = active ? tone.selectedFg : tone.muted
			const needs = item.needsYou === true && !closed
			// one line a row: the title takes what's left, cut with "…", and keeps two spaces before the rest
			const others = [1, idWidth, needs ? "needs you".length : 0, whenWidth].filter((w) => w > 0)
			const budget = model.listWidth - 2 - others.reduce((a, b) => a + b, 0) - others.length - 1
			const title = model.listWidth > 0 ? fit(item.title, budget) : item.title
			return h.box
				.key(item.id)
				.style({ flexDirection: "row", gap: 1, paddingX: 1, ...(active ? { backgroundColor: tone.selected } : {}) })
				.on("mousedown", InboxCoreMessage.ClickedOpen({ item: item.id }))
				.children(
					h.text.style({ fg: item.read ? quiet : tone.accent, flexShrink: 0 }).children(item.read ? " " : "●"),
					idWidth > 0 && h.text.style({ fg: quiet, flexShrink: 0 }).children((item.prefix ?? "").padEnd(idWidth)),
					h.text
						.style({ fg, flexGrow: 1, flexShrink: 1, marginRight: 1, wrapMode: "none" })
						.children(item.read ? title : h.b(title)),
					needs && h.text.style({ fg: active ? fg : tone.warning, flexShrink: 0 }).children("needs you"),
					h.text.style({ fg: quiet, flexShrink: 0 }).children(whenOf(item).padStart(whenWidth)),
				)
		}

		// the highlighted row in full, in the room under the list
		const details = (item: InboxItem) =>
			h.box
				.key(`details:${item.id}`)
				.style({ flexDirection: "column", flexGrow: 1, marginTop: 1, paddingX: 1, paddingTop: 1, border: ["top"], borderColor: tone.line })
				.children(
					h.text.style({ fg: tone.muted }).children(item.prefix ?? ""),
					h.text.children(h.b(item.title)),
					h.text
						.style({ marginTop: 1 })
						.children(
							h.span.style({ fg: tone.muted }).children(item.closed ?? item.summary),
							...(item.needsYou === true && item.closed === undefined
								? ["   ", h.span.style({ fg: tone.warning }).children("needs you")]
								: []),
						),
					item.detail !== undefined && h.text.style({ marginTop: 1 }).children(item.detail),
				)

		return h.box.style({ flexDirection: "column", flexGrow: 1 }).children(
			h.text.children(
				...VIEWS.flatMap(([view, label]) => {
					const count = counts[view]
					const text = count > 0 ? `${label} ${count}` : label
					return [
						model.view === view ? h.b(h.u(text)) : h.span.style({ fg: tone.muted }).children(text),
						"   ",
					]
				}),
			),
			h.box
				.style({ flexDirection: "column", marginTop: 1 })
				.onMount(MeasureList({}).pipe(Mount.map((width) => InboxTuiMessage.MeasuredList({ width }))))
				.children(
				props.loading === true
					? h.text.style({ fg: tone.muted }).children("Loading…")
					: rows.length === 0
						? h.text
								.style({ fg: tone.muted, paddingX: 1 })
								.children(
									model.view === "snoozed"
										? "Nothing snoozed."
										: model.view === "unread"
											? "Nothing unread."
											: (props.empty ?? "You're all caught up."),
								)
						: shown.flatMap((item) => [
								row(item),
								model.snoozing === item.id &&
									h.text
										.key(`${item.id}:snooze`)
										.style({ fg: tone.muted, paddingX: 3 })
										.children(
											"Snooze until  ",
											...choices.slice(0, 9).flatMap((c, i) => [h.b(String(i + 1)), ` ${c.label}   `]),
											"esc cancel",
										),
							]),
				rows.length > end && h.text.style({ fg: tone.muted, paddingX: 1 }).children(`${rows.length - end} more`),
			),
			props.undo != null &&
				h.text.style({ marginTop: 1 }).children(props.undo.text, "   ", h.span.style({ fg: tone.muted }).children("z undo")),
			focused !== undefined && props.loading !== true ? details(focused) : h.box.key("details").style({ flexGrow: 1 }),
			h.text
				.style({ fg: tone.muted, marginTop: 1 })
				.children(
					hints([
						["j/k", "move"],
						["↵", "open"],
						...(canDone(props) ? ([["e", "done"]] as const) : []),
						...(canRead(props) ? ([["u", "read"]] as const) : []),
						...(choices.length > 0 ? ([["s", "snooze"]] as const) : []),
						["v", "view"],
					]),
				),
		)
	},
})
