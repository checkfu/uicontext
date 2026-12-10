import { Component, UiSchema } from "effect/ui"
import { iconStroke } from "../../../IconStroke.ts"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { Schema } from "effect"
import * as Agent from "../../../agent/Agent.ts"
import { Button } from "../../../Button.ts"
import { formatCount, formatNumber } from "../../../domain/Format.ts"
import { Avatar } from "../../../Glyph.ts"
import { sx } from "../../../Sx.ts"
import { tint } from "../../../tints.stylex.ts"
import { color, corner, density, elevation, font, motion, priority, space, status as statusInk, stroke, weight, typography } from "../../../tokens.stylex.ts"
import {
	ChannelListDoc, formatDue, groupByStatus, isOverdue, type ListItem, ListItem as ListItemSchema, ListPriority, ListStatus, ListView,
	priorities, priorityLabel, statuses, statusLabel,
} from "../domain/ChannelTools.ts"
import { localeSource } from "../../../Locale.ts"
import { Menu } from "../../../Menu.ts"

// Fill with AI loads with the first list shown; until then its menu stands in, shut
const ListFill = Component.lazy("ListFill", () => import("./ListFill.ts").then((module) => module.ListFill))

// A channel's List tab: a small tracker the channel keeps beside its talk. A table (Task, Status,
// Priority, Owner, Due) or a board with a column per status. Every field edits in place with a native
// control; the task's title edits inline (Enter saves, Escape puts it back). "Add item" opens a row
// that stays open for the next one. "Fill with AI" proposes a column's values from what people said;
// each applied proposal saves through its own write, and `RequestedReload` asks the app to show the
// saved list. Every other change is a request: the app keeps the items.

export const ChannelListProps = Schema.Struct({
	list: ChannelListDoc,
	/** who can own an item */
	people: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
	/** ISO: what counts as overdue */
	now: Schema.String,
	view: ListView,
	agentId: Schema.optional(Schema.String),
})
export type ChannelListProps = typeof ChannelListProps.Type

const ChannelListModel = Schema.Struct({
	/** the title being edited, and its text as typed */
	editing: Schema.NullOr(Schema.Struct({ id: Schema.String, text: Schema.String })),
	/** the open new-item row: the status it goes under, and its text */
	adding: Schema.NullOr(Schema.Struct({ status: ListStatus, text: Schema.String })),
})
export type ChannelListModel = typeof ChannelListModel.Type

export const ChannelListMessage = UiSchema.TaggedEnum({
	ClickedView: { view: ListView },
	ClickedAddItem: { status: ListStatus },
	UpdatedNewItem: { text: Schema.String },
	/** the field's text as the browser had it at Enter: the last keys count */
	SubmittedNewItem: { title: Schema.String },
	PressedNewItemEscape: {},
	ClickedTitle: { id: Schema.String },
	UpdatedTitle: { text: Schema.String },
	SubmittedTitle: { title: Schema.String },
	BlurredTitle: {},
	PressedTitleEscape: {},
	PickedStatus: { id: Schema.String, value: Schema.String },
	PickedPriority: { id: Schema.String, value: Schema.String },
	PickedOwner: { id: Schema.String, value: Schema.String },
	PickedDue: { id: Schema.String, value: Schema.String },
	ClickedRemove: { id: Schema.String },
	ChangedByAi: {},
})
export type ChannelListMessage = typeof ChannelListMessage.Type

export const ChannelListEvents = UiSchema.TaggedEnum({
	RequestedView: { view: ListView },
	RequestedAdd: { title: Schema.String, status: ListStatus },
	RequestedChange: { item: ListItemSchema },
	RequestedRemove: { id: Schema.String },
	/** AI fill changed items: drop what's held here and show the saved list */
	RequestedReload: {},
})
export type ChannelListEvents = typeof ChannelListEvents.Type

const NewItem = Html.ref("ChannelList.newItem", "input")
const TitleField = Html.ref("ChannelList.title", "input")
const silent = () => Component.noop

const narrow = "@container channel-list (max-width: 560px)"
const fine = "@media (hover: hover) and (pointer: fine)"

// each status and priority in its ink on a tint of it: the pill at 16% (priority 14%), the lane at 9%
const statusPill = stylex.create({
	todo: { color: statusInk.todo, backgroundColor: `color-mix(in srgb, ${statusInk.todo} 16%, transparent)` },
	doing: { color: statusInk.progress, backgroundColor: `color-mix(in srgb, ${statusInk.progress} 16%, transparent)` },
	blocked: { color: color.danger, backgroundColor: tint.dangerSoft },
	done: { color: color.success, backgroundColor: tint.successSoft },
})
const priorityPill = stylex.create({
	p0: { color: priority.urgent, backgroundColor: `color-mix(in srgb, ${priority.urgent} 14%, transparent)` },
	p1: { color: color.muted, backgroundColor: `color-mix(in srgb, ${color.muted} 14%, transparent)` },
	p2: { color: priority.low, backgroundColor: `color-mix(in srgb, ${priority.low} 14%, transparent)` },
})
const laneTint = stylex.create({
	todo: { backgroundColor: `color-mix(in srgb, ${statusInk.todo} 9%, transparent)` },
	doing: { backgroundColor: `color-mix(in srgb, ${statusInk.progress} 9%, transparent)` },
	blocked: { backgroundColor: tint.dangerWash },
	done: { backgroundColor: tint.successWash },
})
const laneInk = stylex.create({
	todo: { color: statusInk.todo },
	doing: { color: statusInk.progress },
	blocked: { color: color.danger },
	done: { color: color.success },
})

const pressable = {
	cursor: "pointer",
	transform: { default: "none", ":active": `scale(${motion.press})` },
	transitionProperty: "transform, background-color, color",
	transitionDuration: motion.fast,
	transitionTimingFunction: motion.easeOut,
	outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	outlineOffset: stroke.focusGap,
} as const

const styles = stylex.create({
	root: { containerName: "channel-list", containerType: "inline-size", flexGrow: 1, minBlockSize: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	column: { boxSizing: "border-box", paddingBlock: { default: space.xl, [narrow]: space.lg }, paddingInline: { default: space.xl, [narrow]: space.lg } },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, marginBlockEnd: space.lg },
	titles: { display: "flex", alignItems: "baseline", gap: space.sm, flexGrow: 1, minWidth: 0 },
	title: { margin: 0, fontSize: font.xl, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: "-0.01em", overflowWrap: "anywhere" },
	count: { flexShrink: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	// the table: a real table on a wide frame, stacked cards on a narrow one
	table: { inlineSize: "100%", borderCollapse: "separate", borderSpacing: 0, fontSize: font.sm, display: { default: "table", [narrow]: "block" } },
	thead: { display: { default: "table-header-group", [narrow]: "none" } },
	tbody: { display: { default: "table-row-group", [narrow]: "grid" }, gap: space.sm },
	th: {
		paddingBlock: space.sm,
		paddingInline: space.md,
		textAlign: "start",
		fontWeight: weight.medium,
		color: color.muted,
		whiteSpace: "nowrap",
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	tr: {
		display: { default: "table-row", [narrow]: "grid" },
		gridTemplateColumns: "minmax(0, 1fr) auto",
		gap: space.xs,
		padding: { default: 0, [narrow]: space.md },
		borderRadius: { default: 0, [narrow]: corner.card },
		borderWidth: { default: 0, [narrow]: 1 },
		borderStyle: "solid",
		borderColor: color.line,
	},
	td: {
		display: { default: "table-cell", [narrow]: "flex" },
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.sm,
		gridColumn: { default: "auto", [narrow]: "1 / -1" },
		paddingBlock: { default: space.sm, [narrow]: 0 },
		paddingInline: { default: space.md, [narrow]: 0 },
		verticalAlign: "middle",
		borderBottomWidth: { default: 1, [narrow]: 0 },
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		minWidth: 0,
	},
	// a stacked row names each field, as the table head does on a wide one
	cellLabel: { display: { default: "none", [narrow]: "inline" }, color: color.muted, fontSize: font.xs },
	tdTask: { inlineSize: { default: "40%", [narrow]: "auto" }, gridColumn: { default: "auto", [narrow]: "1" } },
	tdRemove: { inlineSize: 36, gridColumn: { default: "auto", [narrow]: "2" }, gridRow: { default: "auto", [narrow]: "1" } },
	taskButton: {
		...pressable,
		display: "block",
		inlineSize: "100%",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.semibold,
		textAlign: "start",
		overflowWrap: "anywhere",
		cursor: "text",
		transform: "none",
	},
	done: { color: color.muted, textDecorationLine: "line-through" },
	field: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minWidth: 0,
		blockSize: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	// a native select drawn as a pill or chip
	pill: {
		...pressable,
		appearance: "none",
		blockSize: { default: 24, "@media (pointer: coarse)": 36 },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.pill,
		fontFamily: "inherit",
		fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" },
		fontWeight: weight.semibold,
		whiteSpace: "nowrap",
		textAlign: "center",
	},
	chip: { borderRadius: corner.tag, paddingInline: space.sm, fontVariantNumeric: "tabular-nums" },
	chipLabel: { display: "inline-flex", alignItems: "center" },
	owner: { color: color.info, backgroundColor: tint.infoSoft, borderRadius: corner.tag, maxInlineSize: 180, textOverflow: "ellipsis" },
	ownerNone: { color: color.muted, backgroundColor: "transparent", boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}` },
	date: {
		...pressable,
		blockSize: { default: 26, "@media (pointer: coarse)": 36 },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		fontVariantNumeric: "tabular-nums",
		transform: "none",
	},
	overdue: { color: color.danger, fontWeight: weight.semibold },
	remove: {
		...pressable,
		display: "inline-grid",
		placeItems: "center",
		inlineSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		color: { default: color.faint, [fine]: { default: color.faint, ":hover": color.danger } },
	},
	addRow: { display: "flex", gap: space.sm, alignItems: "center", paddingBlock: space.sm },
	empty: { margin: 0, paddingBlock: space.xl, textAlign: "center", color: color.muted, fontSize: font.sm },
	// the board: a column per status, scrolling sideways on a narrow frame
	board: { display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(240px, 1fr)", gap: space.md, overflowX: "auto", paddingBlockEnd: space.sm },
	lane: { display: "flex", flexDirection: "column", gap: space.sm, padding: space.sm, borderRadius: corner.card, minWidth: 0 },
	laneHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, paddingInline: space.xs, paddingBlock: space.xs, fontSize: font.sm, fontWeight: `calc(${weight.semibold} + 50)` },
	laneCount: { fontWeight: weight.medium, fontVariantNumeric: "tabular-nums", opacity: 0.8 },
	card: {
		display: "grid",
		gap: space.sm,
		padding: space.md,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.panel,
		boxShadow: `0 0 0 ${stroke.hairline} ${color.line}, ${elevation.card}`,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		fontSize: font.sm,
	},
	cardTitle: { margin: 0, fontFamily: typography.cardTitleFamily, fontWeight: typography.cardTitleWeight, letterSpacing: typography.cardTitleTracking, overflowWrap: "anywhere" },
	cardMeta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	cardOwner: { display: "inline-flex", alignItems: "center", gap: space.xs, minWidth: 0 },
	laneAdd: {
		...pressable,
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		blockSize: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		color: "inherit",
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
	},
})

const ListAgent = Agent.contract({
	component: "ChannelList",
	message: ChannelListMessage,
	id: (props: ChannelListProps) => props.agentId ?? `channel-list:${props.list.conversation}`,
	label: (_model: ChannelListModel, props) => props.list.title,
	snapshot: {
		schema: Schema.Struct({ title: Schema.String, view: Schema.String, items: Schema.Array(ListItemSchema) }),
		from: (_model, props) => ({ title: props.list.title, view: props.view, items: props.list.items }),
	},
	actions: {
		ClickedView: { description: "Show the list as a table or a board: view table or board", consequential: false },
		ClickedAddItem: { description: "Open a new item's row under a status (todo, doing, blocked, done)", consequential: false },
		SubmittedNewItem: { description: "Add an item with this title, under the open row's status (Not started if none is open)" },
		PickedStatus: { description: "Set an item's status: value todo, doing, blocked or done" },
		PickedPriority: { description: "Set an item's priority: value p0, p1 or p2" },
		PickedOwner: { description: "Set an item's owner by person id; an empty value clears it" },
		PickedDue: { description: "Set an item's due day as YYYY-MM-DD; an empty value clears it" },
		ClickedRemove: { description: "Remove an item from the list" },
	},
})

type Step = { readonly props: ChannelListProps }
const itemOf = ($: Step, id: string) => $.props.list.items.find((i) => i.id === id)

/** Asks for the item with `change` applied, unless nothing changes. */
const change = ($: Step, id: string, patch: (item: ListItem) => ListItem) => {
	const item = itemOf($, id)
	const next = item === undefined ? undefined : patch(item)
	return item === undefined || next === undefined || JSON.stringify(next) === JSON.stringify(item) ? undefined : next
}

const titleOf = (text: string) => text.replace(/\s+/gu, " ").trim()

export const ChannelList = Html.component({
	name: "ChannelList",
	props: ChannelListProps,
	model: ChannelListModel,
	message: ChannelListMessage,
	events: ChannelListEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ editing: null, adding: null }),
	subscriptions: ($) => [ListAgent($)],
	update: {
		ClickedView: ($, { view }) => (view === $.props.view ? $.model : $.emit(ChannelListEvents.RequestedView({ view }))),
		ClickedAddItem: ($, { status }) =>
			$.evolve({ adding: { status, text: $.model.adding?.status === status ? $.model.adding.text : "" }, editing: null }).run(HtmlCommand.focus(NewItem, silent)),
		UpdatedNewItem: ($, { text }) => ($.model.adding === null ? $.model : $.evolve({ adding: { status: $.model.adding.status, text } })),
		SubmittedNewItem: ($, { title }) => {
			const text = titleOf(title)
			const status = $.model.adding?.status ?? "todo"
			if (text === "") return $.model
			// the row stays open for the next item
			return $.evolve({ adding: { status, text: "" } }).emit(ChannelListEvents.RequestedAdd({ title: text, status }))
		},
		PressedNewItemEscape: ($) => $.evolve({ adding: null }),
		ClickedTitle: ($, { id }) => {
			const item = itemOf($, id)
			return item === undefined ? $.model : $.evolve({ editing: { id, text: item.title } }).run(HtmlCommand.focus(TitleField, silent))
		},
		UpdatedTitle: ($, { text }) => ($.model.editing === null ? $.model : $.evolve({ editing: { id: $.model.editing.id, text } })),
		SubmittedTitle: ($, { title }) => {
			const editing = $.model.editing
			if (editing === null) return $.model
			const text = titleOf(title)
			const next = text === "" ? undefined : change($, editing.id, (item) => ({ ...item, title: text }))
			const step = $.evolve({ editing: null })
			return next === undefined ? step : step.emit(ChannelListEvents.RequestedChange({ item: next }))
		},
		BlurredTitle: ($) => {
			const editing = $.model.editing
			if (editing === null) return $.model
			const text = titleOf(editing.text)
			const next = text === "" ? undefined : change($, editing.id, (item) => ({ ...item, title: text }))
			const step = $.evolve({ editing: null })
			return next === undefined ? step : step.emit(ChannelListEvents.RequestedChange({ item: next }))
		},
		PressedTitleEscape: ($) => $.evolve({ editing: null }),
		PickedStatus: ($, { id, value }) => {
			const status = statuses.find((s) => s === value)
			const next = status === undefined ? undefined : change($, id, (item) => ({ ...item, status }))
			return next === undefined ? $.model : $.emit(ChannelListEvents.RequestedChange({ item: next }))
		},
		PickedPriority: ($, { id, value }) => {
			const level = priorities.find((p) => p === value)
			const next = level === undefined ? undefined : change($, id, (item) => ({ ...item, priority: level }))
			return next === undefined ? $.model : $.emit(ChannelListEvents.RequestedChange({ item: next }))
		},
		PickedOwner: ($, { id, value }) => {
			const owner = value === "" ? null : $.props.people.some((p) => p.id === value) ? value : undefined
			const next = owner === undefined ? undefined : change($, id, (item) => ({ ...item, owner }))
			return next === undefined ? $.model : $.emit(ChannelListEvents.RequestedChange({ item: next }))
		},
		PickedDue: ($, { id, value }) => {
			const due = value === "" ? null : /^\d{4}-\d{2}-\d{2}$/u.test(value) ? value : undefined
			const next = due === undefined ? undefined : change($, id, (item) => ({ ...item, due }))
			return next === undefined ? $.model : $.emit(ChannelListEvents.RequestedChange({ item: next }))
		},
		ClickedRemove: ($, { id }) => (itemOf($, id) === undefined ? $.model : $.evolve({ editing: null }).emit(ChannelListEvents.RequestedRemove({ id }))),
		ChangedByAi: ($) => $.emit(ChannelListEvents.RequestedReload()),
	},
	view: (h, model) => {
		const { list, people, now, view } = h.props
		const nameOf = (id: string | null) => (id === null ? undefined : people.find((p) => p.id === id)?.name)
		const statusSelect = (item: ListItem) =>
			h.select.attrs({
				"aria-label": `Status of ${item.title}`,
				...sx(styles.pill, statusPill[item.status]),
			}).value(item.status).on("change", ({ value }) => ChannelListMessage.PickedStatus({ id: item.id, value })).children(
				...statuses.map((s) => h.option.key(s).attrs({ value: s }).children(statusLabel[s])),
			)
		const prioritySelect = (item: ListItem) =>
			h.select.attrs({
				"aria-label": `Priority of ${item.title}`,
				...sx(styles.pill, styles.chip, priorityPill[item.priority]),
			}).value(item.priority).on("change", ({ value }) => ChannelListMessage.PickedPriority({ id: item.id, value })).children(
				...priorities.map((p) => h.option.key(p).attrs({ value: p }).children(priorityLabel[p])),
			)
		const ownerSelect = (item: ListItem) =>
			h.select.attrs({ "aria-label": `Owner of ${item.title}`, ...sx(styles.pill, styles.chip, styles.owner, item.owner === null && styles.ownerNone) })
				.value(item.owner ?? "")
				.on("change", ({ value }) => ChannelListMessage.PickedOwner({ id: item.id, value }))
				.children(
					h.option.key("none").attrs({ value: "" }).children("No owner"),
					...people.map((p) => h.option.key(p.id).attrs({ value: p.id }).children(`@${p.name}`)),
				)
		const dueInput = (item: ListItem) =>
			h.input.attrs({ type: "date", "aria-label": `Due date of ${item.title}`, ...sx(styles.date, isOverdue(item, now) && styles.overdue) })
				.value(item.due ?? "")
				.on("change", ({ value }) => ChannelListMessage.PickedDue({ id: item.id, value }))
		const titleCell = (item: ListItem) =>
			model.editing?.id === item.id
				? h.form.attrs({ "aria-label": `Rename ${item.title}` })
					.on("submit", ({ fields }) => ChannelListMessage.SubmittedTitle({ title: fields["title"] ?? model.editing?.text ?? "" }))
					.children(
						h.input.ref(TitleField).attrs({ name: "title", "aria-label": "Task", autocomplete: "off", ...sx(styles.field) })
							.value(model.editing.text)
							.on("input", ({ value }) => ChannelListMessage.UpdatedTitle({ text: value }))
							.on("blur", () => ChannelListMessage.BlurredTitle())
							.on("keydown", ({ key, composing }) => (!composing && key === "Escape" ? ChannelListMessage.PressedTitleEscape() : undefined), { preventDefault: true }),
					)
				: h.button.attrs({ type: "button", title: "Rename", ...sx(styles.taskButton, item.status === "done" && styles.done) })
					.on("click", ChannelListMessage.ClickedTitle({ id: item.id }))
					.children(item.title)
		const addForm = (status: typeof ListStatus.Type) =>
			h.form.key(`add:${status}`).attrs({ "aria-label": "New item", ...sx(styles.addRow) })
				.on("submit", ({ fields }) => ChannelListMessage.SubmittedNewItem({ title: fields["title"] ?? model.adding?.text ?? "" }))
				.children(
					h.input.ref(NewItem).attrs({ name: "title", placeholder: "Task name, then Enter", "aria-label": `New item, ${statusLabel[status]}`, autocomplete: "off", ...sx(styles.field) })
						.value(model.adding?.text ?? "")
						.on("input", ({ value }) => ChannelListMessage.UpdatedNewItem({ text: value }))
						.on("keydown", ({ key, composing }) => (!composing && key === "Escape" ? ChannelListMessage.PressedNewItemEscape() : undefined), { preventDefault: true }),
					Button(h, { size: "sm", type: "submit", tone: "primary" }).children("Add"),
				)
		const removeButton = (item: ListItem) =>
			h.button.attrs({ type: "button", "aria-label": `Remove ${item.title}`, title: "Remove", ...sx(styles.remove) })
				.on("click", ChannelListMessage.ClickedRemove({ id: item.id }))
				.children(h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", "aria-hidden": "true" }).children(
					h.path.attrs({ d: "M4 4l8 8M12 4l-8 8", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", ...sx(iconStroke.w150) }),
				))
		const table = h.div.key("table").children(
			list.items.length === 0 && model.adding === null
				? h.p.attrs(sx(styles.empty)).children("Nothing on this list yet. Add the first item.")
				: h.table.attrs({ "aria-label": list.title, ...sx(styles.table) }).children(
					h.thead.attrs(sx(styles.thead)).children(h.tr.children(
						...["Task", "Status", "Priority", "Owner", "Due date"].map((label) => h.th.key(label).attrs({ scope: "col", ...sx(styles.th) }).children(label)),
						h.th.key("actions").attrs({ scope: "col", ...sx(styles.th) }).children(h.span.attrs({ "aria-hidden": "true" }).children("")),
					)),
					h.tbody.attrs(sx(styles.tbody)).children(
						...list.items.map((item) => h.tr.key(item.id).attrs(sx(styles.tr)).children(
							h.td.attrs(sx(styles.td, styles.tdTask)).children(titleCell(item)),
							h.td.attrs(sx(styles.td)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.cellLabel) }).children("Status"), statusSelect(item)),
							h.td.attrs(sx(styles.td)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.cellLabel) }).children("Priority"), prioritySelect(item)),
							h.td.attrs(sx(styles.td)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.cellLabel) }).children("Owner"), ownerSelect(item)),
							h.td.attrs(sx(styles.td)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.cellLabel) }).children("Due"), dueInput(item)),
							h.td.attrs(sx(styles.td, styles.tdRemove)).children(removeButton(item)),
						)),
					),
				),
			model.adding !== null && addForm(model.adding.status),
		)
		const board = h.div.key("board").attrs(sx(styles.board)).children(
			...groupByStatus(list.items).map(({ status, items }) => {
				return h.section.key(status).attrs({ "aria-label": `${statusLabel[status]}, ${formatCount(items.length, "item")}`, ...sx(styles.lane, laneTint[status]) }).children(
					h.div.attrs(sx(styles.laneHead, laneInk[status])).children(
						h.span.children(statusLabel[status]),
						h.span.attrs(sx(styles.laneCount)).children(formatNumber(items.length)),
					),
					...items.map((item) => {
						const owner = nameOf(item.owner)
						return h.article.key(item.id).attrs({ tabindex: "0", "aria-label": item.title, ...sx(styles.card) }).children(
							h.p.attrs(sx(styles.cardTitle, item.status === "done" && styles.done)).children(item.title),
							h.div.attrs(sx(styles.cardMeta)).children(
								owner !== undefined && h.span.attrs(sx(styles.cardOwner)).children(Avatar(h, { id: item.owner ?? "", name: owner }, 18), owner),
								h.span.attrs(sx(styles.pill, styles.chip, styles.chipLabel, priorityPill[item.priority]))
									.children(priorityLabel[item.priority]),
								item.due !== null && h.span.attrs(sx(isOverdue(item, now) && styles.overdue)).children(formatDue(item.due)),
							),
							statusSelect(item),
						)
					}),
					model.adding?.status === status
						? addForm(status)
						: h.button.attrs({ type: "button", ...sx(styles.laneAdd, laneInk[status]) }).on("click", ChannelListMessage.ClickedAddItem({ status })).children("+ Add item"),
				)
			}),
		)
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.column)).children(
				h.div.attrs(sx(styles.head)).children(
					h.div.attrs(sx(styles.titles)).children(
						h.h2.attrs(sx(styles.title)).children(list.title),
						h.span.attrs(sx(styles.count)).children(formatCount(list.items.length, "item")),
					),
					SegmentedControl(h, {
						label: "View",
						size: "sm",
						value: view,
						options: [{ value: "table", label: "Table" }, { value: "board", label: "Board" }],
						onChange: (v) => ChannelListMessage.ClickedView({ view: v === "board" ? "board" : "table" }),
					}),
					ListFill(h, {
						key: `fill:${list.conversation}`,
						props: { conversation: list.conversation, items: list.items, people },
						onEmit: { ChangedList: () => ChannelListMessage.ChangedByAi() },
						fallback: () => Menu(h, {
							key: "fill",
							props: { label: "Fill with AI", size: "sm", align: "end", disabled: true, entries: [] },
							onEmit: { RequestedPick: () => undefined, RequestedToggle: () => undefined, RequestedPickRadio: () => undefined },
						}),
					}),
					Button(h, { size: "sm", tone: "primary" }).on("click", ChannelListMessage.ClickedAddItem({ status: "todo" })).children("Add item"),
				),
				view === "table" ? table : board,
			),
		)
	},
})
