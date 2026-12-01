import { Component, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Avatar, Glyph, GlyphView } from "../Glyph.ts"
import { buttonStyle } from "../Button.ts"
import { Popover, PopoverTrigger } from "../Popover.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, space } from "../tokens.stylex.ts"
import { timeText } from "./Activity.ts"
import { Actor } from "./Attribution.ts"

// K-INBOX: the things that changed or wait on the person, each linking to its object. Rows are
// links (so opening one is a real navigation, middle-click included) in a list with one Tab stop:
// arrows or j/k move, Enter opens, e marks done, u toggles read, s snoozes. Rows that need the person
// (an approval, a question, a paused agent) stand out, so an agent waiting is never missed; a row
// whose matter closed since says so and greys out. Snooze choices come from the app, which owns
// time zones and working hours.
//
// A row that waits on the person can carry its answers (`actions`: Allow, Deny, Answer), shown as
// buttons on the row while it's open, so one list serves approvals across sessions: a click reports
// `RequestedAction { item, action }` and the row's link opens the full card. An agent answers through
// `ClickedItemAction`, consequential by default, naming the row it applies to.

export const InboxAction = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** the main answer is accent; a refusal or a delete is danger */
	tone: Schema.optional(Schema.Literals(["neutral", "accent", "danger"])),
	/** an agent taking it asks the person first; true unless it changes nothing */
	consequential: Schema.optional(Schema.Boolean),
})
export type InboxAction = typeof InboxAction.Type

export const InboxItem = Schema.Struct({
	id: Schema.String,
	/** the object: "Export to CSV drops the last row" */
	title: Schema.String,
	/** what happened: "Ada mentioned you", "Scout needs a decision" */
	summary: Schema.String,
	/** "ENG-12" */
	prefix: Schema.optional(Schema.String),
	by: Schema.optional(Actor),
	/** the object's status or kind, before the title */
	glyph: Schema.optional(Glyph),
	/** a real link to the object */
	href: Schema.String,
	at: Schema.String,
	read: Schema.Boolean,
	/** an ISO timestamp: hidden from All until then */
	snoozedUntil: Schema.optional(Schema.String),
	/** waiting on the person: an approval, a question, a paused agent */
	needsYou: Schema.optional(Schema.Boolean),
	/** why it no longer needs anything: "Completed since", "Answered by Ben" */
	closed: Schema.optional(Schema.String),
	/** answers on the row while it's open: Allow, Deny */
	actions: Schema.optional(Schema.Array(InboxAction)),
})
export type InboxItem = typeof InboxItem.Type

export const SnoozeChoice = Schema.Struct({ label: Schema.String, until: Schema.String })
export type SnoozeChoice = typeof SnoozeChoice.Type

export const InboxView = Schema.Literals(["all", "unread", "snoozed"])
export type InboxView = typeof InboxView.Type

export const InboxProps = Schema.Struct({
	label: Schema.String,
	agentId: Schema.optional(Schema.String),
	items: Schema.Array(InboxItem),
	/** the open item, highlighted */
	current: Schema.optional(Schema.NullOr(Schema.String)),
	snoozeChoices: Schema.optional(Schema.Array(SnoozeChoice)),
	now: Schema.optional(Schema.String),
	loading: Schema.optional(Schema.Boolean),
	/**
	 * which row controls the app handles; both by default. A list whose rows have no read state you can
	 * set (read: false) or no done (done: false) shows no such control, key or agent action.
	 */
	tools: Schema.optional(Schema.Struct({ read: Schema.optional(Schema.Boolean), done: Schema.optional(Schema.Boolean) })),
	/** what an empty inbox says: "You're all caught up" */
	empty: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type InboxProps = typeof InboxProps.Type

export const InboxModel = Schema.Struct({
	view: InboxView,
	focus: Schema.NullOr(Schema.String),
	snoozing: Schema.NullOr(Schema.String),
})
export type InboxModel = typeof InboxModel.Type

export const InboxMessage = UiSchema.TaggedEnum({
	ChoseView: { view: InboxView },
	FocusedItem: { item: Schema.String },
	PressedKey: { key: Schema.String },
	ClickedOpen: { item: Schema.String },
	ClickedRead: { item: Schema.String, read: Schema.Boolean },
	ClickedDone: { item: Schema.String },
	ToggledSnooze: { item: Schema.String, open: Schema.Boolean },
	ClickedSnooze: { item: Schema.String, until: Schema.String },
	ClickedUnsnooze: { item: Schema.String },
	ClickedMarkAllRead: {},
	ClickedItemAction: { item: Schema.String, action: Schema.String },
	CompletedFocus: { found: Schema.Boolean },
})
export type InboxMessage = typeof InboxMessage.Type

export const InboxEvents = UiSchema.TaggedEnum({
	/** the person opened it (by keyboard; a click follows the row's link) */
	RequestedOpen: { item: Schema.String },
	RequestedRead: { items: Schema.Array(Schema.String), read: Schema.Boolean },
	/** done: out of the inbox */
	RequestedDone: { item: Schema.String },
	/** until: an ISO timestamp, or null to wake it now */
	RequestedSnooze: { item: Schema.String, until: Schema.NullOr(Schema.String) },
	/** one of a row's answers */
	RequestedAction: { item: Schema.String, action: Schema.String },
})
export type InboxEvents = typeof InboxEvents.Type

const snoozed = (item: InboxItem, now: string | undefined) =>
	item.snoozedUntil !== undefined && (now === undefined || item.snoozedUntil > now)

/** The rows a view shows: snoozed ones only under Snoozed, until they wake. */
export const inboxRows = (items: ReadonlyArray<InboxItem>, view: InboxView, now: string | undefined) =>
	items.filter((i) => (view === "snoozed" ? snoozed(i, now) : !snoozed(i, now) && (view === "all" || !i.read)))

/** A row's answer, while the row is open. */
const actionOf = (props: InboxProps, item: string, action: string) => {
	const found = props.items.find((i) => i.id === item)
	return found === undefined || found.closed !== undefined ? undefined : found.actions?.find((a) => a.id === action)
}

const canRead = (props: InboxProps) => props.tools?.read !== false
const canDone = (props: InboxProps) => props.tools?.done !== false

const itemText = (i: InboxItem) => `${i.summary}: ${i.prefix === undefined ? "" : `${i.prefix} `}${i.title}`

const InboxAgent = Agent.contract({
	component: "Inbox",
	message: InboxMessage,
	id: (props: InboxProps) => props.agentId ?? `inbox:${props.label}`,
	label: (_model: InboxModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			view: InboxView,
			unread: Schema.Number,
			needsYou: Schema.Number,
			rows: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					text: Schema.String,
					read: Schema.Boolean,
					needsYou: Schema.Boolean,
					closed: Schema.NullOr(Schema.String),
					actions: Schema.Array(Schema.String),
				}),
			),
			more: Schema.Number,
			snoozeChoices: Schema.Array(SnoozeChoice),
		}),
		from: (model, props) => {
			const rows = inboxRows(props.items, model.view, props.now)
			const live = inboxRows(props.items, "all", props.now)
			return {
				view: model.view,
				unread: live.filter((i) => !i.read).length,
				needsYou: live.filter((i) => i.needsYou === true && i.closed === undefined).length,
				rows: rows.slice(0, 15).map((i) => ({
					id: i.id,
					text: itemText(i),
					read: i.read,
					needsYou: i.needsYou === true,
					closed: i.closed ?? null,
					actions: i.closed === undefined ? (i.actions ?? []).map((a) => a.id) : [],
				})),
				more: Math.max(0, rows.length - 15),
				snoozeChoices: [...(props.snoozeChoices ?? [])],
			}
		},
	},
	choices: (_model, props) => props.items.map((i) => ({ value: i.id, label: itemText(i) })),
	actions: {
		ChoseView: { description: "Show all, unread or snoozed rows" },
		ClickedOpen: {
			description: "Open a row's object",
			check: (_model, props, message: { readonly item: string }) =>
				props.items.some((i) => i.id === message.item) ? undefined : `There's no row ${message.item}.`,
		},
		ClickedRead: { description: "Mark a row read (true) or unread (false)", enabled: (_model, props) => canRead(props) },
		ClickedDone: { description: "Mark a row done: it leaves the inbox", enabled: (_model, props) => canDone(props) },
		ClickedSnooze: {
			description: "Snooze a row until one of snoozeChoices' until timestamps",
			enabled: (_model, props) => (props.snoozeChoices ?? []).length > 0,
			check: (_model, props, message: { readonly until: string }) =>
				(props.snoozeChoices ?? []).some((c) => c.until === message.until) ? undefined : "Pick one of snoozeChoices.",
		},
		ClickedMarkAllRead: { description: "Mark every row read", enabled: (_model, props) => canRead(props) },
		ClickedItemAction: {
			description: "Answer a row with one of its actions (see its actions), by row id and action id. Target: { id, title, summary }",
			enabled: (_model, props) => props.items.some((i) => i.closed === undefined && (i.actions ?? []).length > 0),
			consequential: (_model, props, m: { readonly item: string; readonly action: string }) =>
				actionOf(props, m.item, m.action)?.consequential !== false,
			targetOf: (_model, props, m: { readonly item: string }) => {
				const found = props.items.find((i) => i.id === m.item)
				return { id: m.item, title: found?.title ?? null, summary: found?.summary ?? null }
			},
			check: (_model, props, m: { readonly item: string; readonly action: string }) => {
				const found = props.items.find((i) => i.id === m.item)
				if (found === undefined) return `There's no row ${m.item}.`
				if (found.closed !== undefined) return `That row is closed: ${found.closed}`
				return actionOf(props, m.item, m.action) === undefined ? `That row has no action ${m.action}.` : undefined
			},
		},
	},
})

const styles = stylex.create({
	root: {
		display: "flex",
		flexDirection: "column",
		minHeight: 0,
		isolation: "isolate",
		color: color.fg,
		fontSize: font.base,
	},
	head: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		paddingInline: space.md,
		paddingBlock: space.sm,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	tab: {
		height: 28,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	tabOn: { backgroundColor: { default: color.selected, ":hover": color.selected }, color: color.fg },
	count: { marginInlineStart: space.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	headAction: { marginInlineStart: "auto" },
	list: { margin: 0, padding: space.xs, listStyle: "none", overflowY: "auto", minHeight: 0 },
	row: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "8px 24px minmax(0, 1fr) auto",
		alignItems: "center",
		columnGap: space.sm,
		minHeight: 52,
		paddingInline: space.sm,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
	},
	rowCurrent: { backgroundColor: { default: color.selected, ":hover": color.selected } },
	// "needs you" is carried by the chip; the row itself stays calm
	rowNeeds: {},
	rowClosed: { opacity: 0.55 },
	unread: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: color.accent },
	who: { display: "grid", placeItems: "center", color: color.agent },
	link: {
		display: "flex",
		flexDirection: "column",
		gap: space.xxs,
		minWidth: 0,
		paddingBlock: space.sm,
		color: "inherit",
		textDecoration: "none",
		outline: { default: "none", ":focus": "2px solid transparent" },
		// the whole row is the link's target
		"::after": { content: '""', position: "absolute", inset: 0, borderRadius: radius.md },
		":focus-visible::after": { outline: `2px solid ${color.focusRing}`, outlineOffset: -2 },
	},
	line: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	title: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	titleUnread: { fontWeight: 600 },
	prefix: { flexShrink: 0, color: color.faint, fontSize: font.sm },
	summary: {
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		color: color.muted,
		fontSize: font.sm,
	},
	needs: {
		flexShrink: 0,
		display: "inline-flex",
		alignItems: "center",
		height: 18,
		paddingInline: space.sm,
		borderRadius: radius.full,
		backgroundColor: color.fg,
		color: color.panel,
		fontSize: font.xs,
		fontWeight: 500,
	},
	side: {
		position: "relative",
		zIndex: 1,
		gridColumn: "4",
		gridRow: "1",
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
	},
	answers: {
		position: "relative",
		zIndex: 1,
		gridColumnStart: "3", gridColumnEnd: "-1",
		gridRow: "2",
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		marginTop: `calc(-1 * ${space.xxs})`,
		paddingBottom: space.md,
	},
	time: {
		color: color.faint,
		fontSize: font.xs,
		whiteSpace: "nowrap",
		paddingInline: space.xs,
		fontVariantNumeric: "tabular-nums",
	},
	tools: {
		display: "flex",
		gap: space.xxs,
		opacity: {
			default: 0,
			":focus-within": 1,
			[stylex.when.ancestor(":hover")]: 1,
			[stylex.when.ancestor(":focus-within")]: 1,
		},
	},
	tool: {
		height: 28,
		minWidth: 28,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.selected },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	choice: {
		display: "flex",
		justifyContent: "space-between",
		gap: space.lg,
		width: "100%",
		height: 32,
		alignItems: "center",
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover, ":focus-visible": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	choiceWhen: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	empty: { padding: space.xxl, textAlign: "center", color: color.faint },
	skeleton: { height: 40, margin: space.xs, borderRadius: radius.md, backgroundColor: color.hover },
})

const Row = Html.ref("Inbox.row", "a")
const MARKS = { person: "", agent: "✦", routine: "↻", integration: "⇄", system: "⚙" } as const

export const Inbox = Html.component({
	name: "Inbox",
	props: InboxProps,
	model: InboxModel,
	message: InboxMessage,
	events: InboxEvents,
	restore: (model) => ({ ...model, snoozing: null }),
}).make({
	init: () => ({ view: "all", focus: null, snoozing: null }),
	subscriptions: ($) => [InboxAgent($)],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const rows = inboxRows(props.items, model.view, props.now)
		const has = (id: string) => props.items.some((i) => i.id === id)
		const focusOn = (id: string) =>
			$.evolve({ focus: id }).run(HtmlCommand.focus(Row.at(id), ({ found }) => InboxMessage.CompletedFocus({ found })))
		return InboxMessage.match(message, {
			ChoseView: ({ view }) => $.evolve({ view, focus: null }),
			FocusedItem: ({ item }) => (model.focus === item ? $.model : $.evolve({ focus: item })),
			PressedKey: ({ key }) => {
				const at = Math.max(
					0,
					rows.findIndex((r) => r.id === model.focus),
				)
				const row = rows[at]
				if (row === undefined) return $.model
				switch (key) {
					case "ArrowDown":
					case "j":
						return rows[at + 1] === undefined ? $.model : focusOn(rows[at + 1]!.id)
					case "ArrowUp":
					case "k":
						return rows[at - 1] === undefined ? $.model : focusOn(rows[at - 1]!.id)
					case "Home":
						return focusOn(rows[0]!.id)
					case "End":
						return focusOn(rows.at(-1)!.id)
					case "e": {
						if (!canDone(props)) return $.model
						// done moves focus to the next row, so the person can keep going
						const next = rows[at + 1] ?? rows[at - 1]
						const step = $.emit(InboxEvents.RequestedDone({ item: row.id }))
						return next === undefined
							? step
							: step.evolve({ focus: next.id }).run(HtmlCommand.focus(Row.at(next.id), () => Component.noop))
					}
					case "u":
						return !canRead(props) ? $.model : $.emit(InboxEvents.RequestedRead({ items: [row.id], read: !row.read }))
					case "s":
						return (props.snoozeChoices ?? []).length === 0 ? $.model : $.evolve({ snoozing: row.id })
					default:
						return $.model
				}
			},
			ClickedOpen: ({ item }) =>
				has(item) ? $.evolve({ focus: item }).emit(InboxEvents.RequestedOpen({ item })) : $.model,
			ClickedRead: ({ item, read }) =>
				has(item) && canRead(props) ? $.emit(InboxEvents.RequestedRead({ items: [item], read })) : $.model,
			ClickedDone: ({ item }) => (has(item) && canDone(props) ? $.emit(InboxEvents.RequestedDone({ item })) : $.model),
			ClickedItemAction: ({ item, action }) =>
				actionOf(props, item, action) === undefined ? $.model : $.emit(InboxEvents.RequestedAction({ item, action })),
			ToggledSnooze: ({ item, open }) =>
				open ? $.evolve({ snoozing: item }) : model.snoozing === item ? $.evolve({ snoozing: null }) : $.model,
			ClickedSnooze: ({ item, until }) =>
				has(item) && (props.snoozeChoices ?? []).some((c) => c.until === until)
					? $.evolve({ snoozing: null }).emit(InboxEvents.RequestedSnooze({ item, until }))
					: $.model,
			ClickedUnsnooze: ({ item }) => (has(item) ? $.emit(InboxEvents.RequestedSnooze({ item, until: null })) : $.model),
			ClickedMarkAllRead: () => {
				const unread = inboxRows(props.items, "all", props.now)
					.filter((i) => !i.read)
					.map((i) => i.id)
				return unread.length === 0 || !canRead(props) ? $.model : $.emit(InboxEvents.RequestedRead({ items: unread, read: true }))
			},
			CompletedFocus: () => $.model,
		})
	},
	view: (h, model) => {
		const props = h.props
		const rows = inboxRows(props.items, model.view, props.now)
		const focusId = rows.some((r) => r.id === model.focus) ? model.focus : (rows[0]?.id ?? null)
		const unread = inboxRows(props.items, "all", props.now).filter((i) => !i.read).length
		const snoozedCount = inboxRows(props.items, "snoozed", props.now).length
		const tab = (view: InboxView, label: string, count: number) =>
			h.button
				.key(view)
				.attrs({
					type: "button",
					"aria-pressed": String(model.view === view),
					...sx(styles.tab, model.view === view && styles.tabOn),
				})
				.on("click", InboxMessage.ChoseView({ view }))
				.children(label, count > 0 && h.span.attrs(sx(styles.count)).children(String(count)))

		const rowView = (item: InboxItem) => {
			const popoverId = h.id("snooze", item.id)
			const isSnoozed = snoozed(item, props.now)
			return h.li
				.key(item.id)
				.attrs(
					sx(
						stylex.defaultMarker(),
						styles.row,
						props.current === item.id && styles.rowCurrent,
						item.needsYou === true && item.closed === undefined && styles.rowNeeds,
						item.closed !== undefined && styles.rowClosed,
					),
				)
				.children(
					h.span.attrs({ "aria-hidden": "true", ...sx(!item.read && styles.unread) }),
					h.span
						.attrs({ "aria-hidden": "true", ...sx(styles.who) })
						.children(
							item.by === undefined
								? item.glyph !== undefined && GlyphView(h, item.glyph)
								: item.by.kind === "person"
									? Avatar(h, { id: item.by.id, name: item.by.name }, 22)
									: MARKS[item.by.kind],
						),
					h.a
						.ref(Row.at(item.id))
						.attrs({
							href: item.href,
							tabindex: item.id === focusId ? "0" : "-1",
							"aria-current": props.current === item.id ? "page" : undefined,
							"aria-label": `${item.read ? "" : "Unread. "}${item.needsYou === true && item.closed === undefined ? "Needs you. " : ""}${itemText(item)}${item.closed === undefined ? "" : `. ${item.closed}`}`,
							...sx(styles.link),
						})
						.on("focusin", InboxMessage.FocusedItem({ item: item.id }))
						.on("click", InboxMessage.ClickedOpen({ item: item.id }))
						.children(
							h.span
								.attrs(sx(styles.line))
								.children(
									item.by !== undefined && item.glyph !== undefined && GlyphView(h, item.glyph, 14),
									item.prefix !== undefined && h.span.attrs(sx(styles.prefix)).children(item.prefix),
									h.span.attrs(sx(styles.title, !item.read && styles.titleUnread)).children(item.title),
								),
							h.span
								.attrs(sx(styles.line))
								.children(
									item.needsYou === true &&
										item.closed === undefined &&
										h.span.attrs(sx(styles.needs)).children("Needs you"),
									h.span.attrs(sx(styles.summary)).children(item.closed ?? item.summary),
								),
						),
					// answers sit under the text, so a row that asks for a decision keeps its full title
					item.closed === undefined &&
						(item.actions ?? []).length > 0 &&
						h.span
							.attrs({ role: "group", "aria-label": `Answer: ${item.title}`, ...sx(styles.answers) })
							// the innermost handler takes the key: Enter and Space press the button, not the row
							.on("keydown", () => undefined)
							.children(
								...(item.actions ?? []).map((a) =>
									h.button
										.key(a.id)
										.attrs({
											type: "button",
											...sx(
												...buttonStyle({
													size: "sm",
													tone: a.tone === "danger" ? "danger" : a.tone === "accent" ? "primary" : "neutral",
													emphasis: a.tone === "accent" ? "solid" : "outline",
												}),
											),
										})
										.on("click", InboxMessage.ClickedItemAction({ item: item.id, action: a.id }))
										.children(a.label),
								),
							),
					h.span.attrs(sx(styles.side)).children(
						h.span.attrs(sx(styles.tools)).children(
							canRead(props) &&
							h.button
								.attrs({
									type: "button",
									tabindex: "-1",
									title: item.read ? "Mark unread (u)" : "Mark read (u)",
									...sx(styles.tool),
								})
								.on("click", InboxMessage.ClickedRead({ item: item.id, read: !item.read }))
								.children(item.read ? "●" : "○"),
							isSnoozed
								? h.button
										.attrs({ type: "button", tabindex: "-1", title: "Wake now", ...sx(styles.tool) })
										.on("click", InboxMessage.ClickedUnsnooze({ item: item.id }))
										.children("Wake")
								: (props.snoozeChoices ?? []).length > 0 &&
										PopoverTrigger(h, { target: popoverId, style: styles.tool })
											.attrs({ tabindex: "-1", title: "Snooze (s)" })
											.children("Snooze"),
							canDone(props) &&
							h.button
								.attrs({ type: "button", tabindex: "-1", title: "Done (e)", ...sx(styles.tool) })
								.on("click", InboxMessage.ClickedDone({ item: item.id }))
								.children("Done"),
						),
						h.time
							.attrs({ datetime: item.at, ...sx(styles.time) })
							.children(
								isSnoozed && item.snoozedUntil !== undefined
									? `Until ${timeText(item.snoozedUntil, undefined, props.locale)}`
									: timeText(item.at, props.now, props.locale),
							),
						!isSnoozed &&
							(props.snoozeChoices ?? []).length > 0 &&
							Popover(h, {
								id: popoverId,
								open: model.snoozing === item.id,
								onToggle: (open) => InboxMessage.ToggledSnooze({ item: item.id, open }),
								label: "Snooze until",
								placement: "bottom-end",
								children: (props.snoozeChoices ?? []).map((c) =>
									h.button
										.key(c.until)
										.attrs({ type: "button", ...sx(styles.choice) })
										.on("click", InboxMessage.ClickedSnooze({ item: item.id, until: c.until }))
										.children(
											c.label,
											h.span.attrs(sx(styles.choiceWhen)).children(timeText(c.until, undefined, props.locale)),
										),
								),
							}),
					),
				)
		}

		return h.section.attrs({ "aria-label": props.label, ...sx(styles.root) }).children(
			h.div.attrs({ role: "group", "aria-label": `${props.label} views`, ...sx(styles.head) }).children(
				tab("all", "All", 0),
				tab("unread", "Unread", unread),
				tab("snoozed", "Snoozed", snoozedCount),
				unread > 0 &&
					canRead(props) &&
					h.button
						.attrs({ type: "button", ...sx(styles.tab, styles.headAction) })
						.on("click", InboxMessage.ClickedMarkAllRead())
						.children("Mark all read"),
			),
			props.loading === true
				? h.div
						.attrs({ "aria-busy": "true" })
						.children(...[0, 1, 2, 3].map((i) => h.div.key(String(i)).attrs(sx(styles.skeleton))))
				: rows.length === 0
					? h.p
							.attrs({ role: "status", ...sx(styles.empty) })
							.children(
								model.view === "snoozed"
									? "Nothing snoozed."
									: model.view === "unread"
										? "Nothing unread."
										: (props.empty ?? "You're all caught up."),
							)
					: h.ul
							.attrs({ "aria-label": props.label, ...sx(styles.list) })
							.on(
								"keydown",
								({ key, ctrl, meta, alt, editable }) =>
									!editable && !ctrl && !meta && !alt && KEYS.has(key) ? InboxMessage.PressedKey({ key }) : undefined,
								{ preventDefault: true },
							)
							.children(...rows.map(rowView)),
		)
	},
})

const KEYS = new Set(["ArrowDown", "ArrowUp", "Home", "End", "j", "k", "e", "u", "s"])
