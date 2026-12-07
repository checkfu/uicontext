import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Menu as KitMenu } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { ChatProject, ConversationSummary } from "../domain/Chat.ts"
import { conversationRow } from "./chat.stylex.ts"
import { formatNumber } from "../domain/Format.ts"
import { motionStyles } from "../Motion.ts"
import { sx, liveRegion, visuallyHidden } from "../Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { iconStroke } from "../IconStroke.ts"
import { only } from "../Emit.ts"
import { countLabel, labels, localeSource, timeZoneOf } from "../Locale.ts"
import { conversationListLabels } from "../locale/en/conversationList.ts"

const { t } = labels(conversationListLabels)

// Conversation List: the chats in an AI chat's sidebar. Pinned chats first, then each project with
// its chats, then the rest by when they last changed: Today, Yesterday, Previous 7 days, Previous 30
// days, then by month and by year. A search field narrows them by title. Each row is a link, and its
// ⋯ menu renames it in place, pins it, files it under a project, shares it or deletes it. The app
// owns the list: every change arrives as a request (`RequestedRename`, `RequestedPin`, `RequestedMove`,
// `RequestedShare`, `RequestedDelete`), to apply at once and undo from a toast.
//
//   ConversationList(h, { props: { conversations, projects, current: chat.id, now, href: "/c/:id" },
//     onEmit: { RequestedDelete: ({ id }) => Msg.DeletedChat({ id }), ... } })

export const ConversationListProps = /* @__PURE__ */ Schema.Struct({
	conversations: Schema.Array(ConversationSummary),
	projects: Schema.optional(Schema.Array(ChatProject)),
	/** the open conversation's id */
	current: Schema.optional(Schema.String),
	/** the present, ISO, for the date groups; the app's clock, never read here */
	now: Schema.String,
	/** a conversation's link, with `:id` where its id goes: "/c/:id" */
	href: Schema.String,
	/** a project's page, with `:id` where its id goes: "/p/:id". Its name links there; the caret folds it. */
	projectHref: Schema.optional(Schema.String),
	/** the open project's id */
	currentProject: Schema.optional(Schema.String),
	/** the time zone the date groups follow; the reader's own when left out */
	timeZone: Schema.optional(Schema.String),
	/** the id agents see this list by */
	agentId: Schema.optional(Schema.String),
})
export type ConversationListProps = typeof ConversationListProps.Type

const RowAction = /* @__PURE__ */ Schema.Literals(["rename", "pin", "unpin", "share", "delete"])

const ConversationListMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	PressedSearchKey: { key: Schema.String },
	RequestedOpenRowMenu: { trigger: Schema.NullOr(Schema.String) },
	RequestedCloseRowMenu: {},
	PickedRowMenuItem: { value: Schema.String },
	/** an agent's way to the row menu: the action on a conversation, by id */
	PickedRowAction: { id: Schema.String, action: RowAction, project: Schema.optional(Schema.NullOr(Schema.String)), title: Schema.optional(Schema.String) },
	ChangedRenameDraft: { draft: Schema.String },
	PressedRenameKey: { key: Schema.String },
	BlurredRename: {},
	ToggledProject: { project: Schema.String },
})

export const ConversationListEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedRename: { id: Schema.String, title: Schema.String },
	RequestedPin: { id: Schema.String, pinned: Schema.Boolean },
	/** file it under `project`, or take it out of any with null */
	RequestedMove: { id: Schema.String, project: Schema.NullOr(Schema.String) },
	RequestedShare: { id: Schema.String },
	RequestedDelete: { id: Schema.String },
})

const ConversationListModel = /* @__PURE__ */ Schema.Struct({
	query: Schema.String,
	/** the row whose ⋯ menu is open */
	menuFor: Schema.NullOr(Schema.String),
	renaming: Schema.NullOr(Schema.Struct({ id: Schema.String, draft: Schema.String })),
	/** projects folded shut */
	folded: Schema.Array(Schema.String),
})
type ConversationListModel = typeof ConversationListModel.Type

// --- date groups -----------------------------------------------------------------------------------

const DAY = 86_400_000
const dayFormats = new Map<string, Intl.DateTimeFormat>()
/** The calendar day an instant falls on in `timeZone`, as days since the epoch. */
const dayNumber = (iso: string, timeZone: string | undefined) => {
	const key = timeZone ?? ""
	let format = dayFormats.get(key)
	if (format === undefined) {
		format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
		dayFormats.set(key, format)
	}
	return Math.floor(Date.parse(`${format.format(new Date(iso))}T00:00:00Z`) / DAY)
}

/**
 * The heading a conversation sits under: "Today", "Yesterday", "Previous 7 days", "Previous 30 days",
 * a month of this year ("October"), or an earlier year ("2025").
 */
export const dateGroupOf = (iso: string, now: string, timeZone?: string): string => {
	if (Number.isNaN(Date.parse(iso))) return "Older"
	const days = dayNumber(now, timeZone) - dayNumber(iso, timeZone)
	if (days <= 0) return "Today"
	if (days === 1) return "Yesterday"
	if (days < 7) return "Previous 7 days"
	if (days < 30) return "Previous 30 days"
	const then = new Date(iso)
	const year = (date: Date) => new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric" }).format(date)
	return year(then) === year(new Date(now))
		? new Intl.DateTimeFormat("en-US", { timeZone, month: "long" }).format(then)
		: year(then)
}

/** Conversations under their date headings, newest first, in the order the headings read. */
export const groupByDate = <T extends Pick<ConversationSummary, "updatedAt">>(conversations: ReadonlyArray<T>, now: string, timeZone?: string) => {
	const sorted = [...conversations].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
	const groups: Array<{ label: string; items: Array<T> }> = []
	for (const conversation of sorted) {
		const label = dateGroupOf(conversation.updatedAt, now, timeZone)
		const last = groups.at(-1)
		if (last?.label === label) last.items.push(conversation)
		else groups.push({ label, items: [conversation] })
	}
	return groups
}

/** Whether a conversation's title has every word of the query, in any case and any order. */
export const matchesQuery = (title: string, query: string) => {
	const words = query.toLocaleLowerCase().split(/\s+/u).filter((w) => w !== "")
	const haystack = title.toLocaleLowerCase()
	return words.every((word) => haystack.includes(word))
}

// --- view ------------------------------------------------------------------------------------------

const RenameField = /* @__PURE__ */ Html.ref("ConversationList.rename", "input")
const SearchField = /* @__PURE__ */ Html.ref("ConversationList.search", "input")
const silent = () => Component.noop
const triggerId = (id: string) => `conversation-menu-${id}`

const styles = stylex.create({
	// fills its container: the search stays put while the chats scroll under it
	root: { display: "flex", flexDirection: "column", gap: space.md, flexGrow: 1, height: "100%", minWidth: 0, minHeight: 0 },
	searchBox: { position: "relative", display: "flex", alignItems: "center" },
	searchIcon: { position: "absolute", insetInlineStart: space.md, color: color.faint, pointerEvents: "none" },
	search: {
		boxSizing: "border-box",
		width: "100%",
		height: density.control,
		paddingInlineStart: 30,
		paddingInlineEnd: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.line, ":focus": color.controlLine },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
		"::-webkit-search-cancel-button": { cursor: "pointer" },
	},
	sections: { display: "flex", flexDirection: "column", gap: space.lg, flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", marginInline: `calc(-1 * ${space.xs})`, paddingInline: space.xs, paddingBottom: space.md },
	section: { display: "flex", flexDirection: "column", gap: 1, minWidth: 0 },
	heading: {
		margin: 0,
		paddingInline: space.md,
		paddingBlock: space.xs,
		color: color.faint,
		fontSize: font.xs,
		fontWeight: weight.medium,
	},
	list: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0, listStyle: "none", minWidth: 0 },
	row: { position: "relative", display: "flex", alignItems: "center", minWidth: 0, borderRadius: corner.control },
	link: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		flexGrow: 1,
		minWidth: 0,
		minHeight: density.control,
		paddingInlineStart: space.md,
		// room for the ⋯ button that sits over the row's end
		paddingInlineEnd: 32,
		borderRadius: corner.control,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		fontSize: font.sm,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	current: { color: color.fg, fontWeight: weight.medium, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	title: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	shared: { flexShrink: 0, color: color.faint },
	more: {
		position: "absolute",
		insetInlineEnd: 2,
		display: "grid",
		placeItems: "center",
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		cursor: "pointer",
		// shown for the row under the pointer, the focused row and the open menu; always on touch
		opacity: {
			default: 0,
			":focus-visible": 1,
			":is([aria-expanded=true])": 1,
			[stylex.when.ancestor(":hover", conversationRow)]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 },
			[stylex.when.ancestor(":focus-within", conversationRow)]: 1,
			"@media (hover: none)": 1,
		},
		transitionProperty: "opacity, background-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	rename: {
		boxSizing: "border-box",
		flexGrow: 1,
		minWidth: 0,
		height: { default: 32, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: `2px solid ${color.focusRing}`,
		outlineOffset: -1,
	},
	project: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "100%",
		minHeight: { default: 32, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	projectName: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	projectRow: { display: "flex", alignItems: "center", minWidth: 0 },
	projectLink: { flexGrow: 1, minWidth: 0, paddingInlineStart: space.xs, textDecoration: "none" },
	projectCurrent: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	fold: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: { default: 24, "@media (pointer: coarse)": density.control },
		height: { default: 32, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.faint,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	count: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontWeight: weight.regular, fontVariantNumeric: "tabular-nums" },
	caret: {
		flexShrink: 0,
		color: color.faint,
		transform: { default: "rotate(0deg)", ":dir(rtl)": "rotate(180deg)" },
		transitionProperty: "transform",
		transitionDuration: motion.move,
		transitionTimingFunction: motion.easeOut,
	},
	caretOpen: { transform: "rotate(90deg)" },
	nested: { paddingInlineStart: space.lg },
	empty: { margin: 0, paddingInline: space.md, paddingBlock: space.lg, color: color.faint, fontSize: font.sm, lineHeight: 1.5 },
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", outline: "none" },
	popup: {
		boxSizing: "border-box",
		minWidth: 200,
		maxWidth: "min(18rem, calc(100vw - 16px))",
		maxHeight: "min(70dvh, 28rem)",
		overflowY: "auto",
		overscrollBehavior: "contain",
		padding: space.xs,
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		outline: "none",
	},
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: density.control,
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
		fontSize: font.sm,
		cursor: "default",
		outline: "none",
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
	},
	itemLabel: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	danger: { color: color.danger },
	check: { flexShrink: 0, width: 14, color: color.fg },
	groupLabel: { paddingInline: space.md, paddingTop: space.sm, paddingBottom: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	separator: { height: 1, marginBlock: space.xs, marginInline: `calc(-1 * ${space.xs})`, backgroundColor: color.line },
})

const Svg = <M>(h: Html.H<M>, d: string, size = 14) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
	)

const ConversationListAgent = Agent.contract({
	component: "ConversationList",
	message: ConversationListMessage,
	id: (props: ConversationListProps) => props.agentId ?? "conversation-list",
	label: () => "Chats",
	snapshot: {
		schema: Schema.Struct({
			count: Schema.Number,
			current: Schema.NullOr(Schema.String),
			query: Schema.String,
			latest: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String, pinned: Schema.Boolean, project: Schema.NullOr(Schema.String) })),
		}),
		from: (model: ConversationListModel, props) => ({
			count: props.conversations.length,
			current: props.current ?? null,
			query: model.query,
			latest: [...props.conversations].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 20)
				.map((c) => ({ id: c.id, title: c.title, pinned: c.pinned === true, project: c.project ?? null })),
		}),
	},
	choices: (_model, props) => props.conversations.map((c) => ({ value: c.id, label: c.title })),
	actions: {
		UpdatedQuery: { description: "Search the chats by title" },
		PickedRowAction: {
			description: "Rename (pass title), pin, unpin, share or delete a chat by its id",
			consequential: (_model, _props, m: { readonly action: string }) => m.action === "delete",
			check: (_model, props, m: { readonly id: string; readonly action: string; readonly title?: string | undefined }) =>
				!props.conversations.some((c) => c.id === m.id)
					? `There's no chat ${m.id}.`
					: m.action === "rename" && (m.title ?? "").trim() === "" ? "Pass the new title." : undefined,
		},
	},
})

/** What a pick in the row menu asks of the app. */
const eventFor = (conversation: ConversationSummary, value: string) => {
	if (value === "pin" || value === "unpin") return ConversationListEvents.RequestedPin({ id: conversation.id, pinned: value === "pin" })
	if (value === "share") return ConversationListEvents.RequestedShare({ id: conversation.id })
	if (value === "delete") return ConversationListEvents.RequestedDelete({ id: conversation.id })
	if (value === "move:none") return ConversationListEvents.RequestedMove({ id: conversation.id, project: null })
	if (value.startsWith("move:")) return ConversationListEvents.RequestedMove({ id: conversation.id, project: value.slice(5) })
	return undefined
}

export const ConversationList = /* @__PURE__ */ Html.component({
	name: "ConversationList",
	props: ConversationListProps,
	model: ConversationListModel,
	message: ConversationListMessage,
	events: ConversationListEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, menuFor: null, renaming: null }),
}).make({
	init: () => ({ query: "", menuFor: null, renaming: null, folded: [] }),
	subscriptions: ($) => [ConversationListAgent($)],
	update: {
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		PressedSearchKey: ($, { key }) => (key === "Escape" && $.model.query !== "" ? $.evolve({ query: "" }) : $.model),
		RequestedOpenRowMenu: ($, { trigger }) => {
			const id = trigger?.startsWith("conversation-menu-") === true ? trigger.slice("conversation-menu-".length) : null
			return id === null ? $.model : $.evolve({ menuFor: id })
		},
		RequestedCloseRowMenu: ($) => $.evolve({ menuFor: null }),
		PickedRowMenuItem: ($, { value }) => {
			const conversation = $.props.conversations.find((c) => c.id === $.model.menuFor)
			if (conversation === undefined) return $.evolve({ menuFor: null })
			if (value === "rename") {
				return $.evolve({ menuFor: null, renaming: { id: conversation.id, draft: conversation.title } })
					.run(HtmlCommand.focus(RenameField, silent))
					.run(HtmlCommand.select(RenameField, silent, { start: 0, end: conversation.title.length }))
			}
			const event = eventFor(conversation, value)
			return event === undefined ? $.evolve({ menuFor: null }) : $.evolve({ menuFor: null }).emit(event)
		},
		PickedRowAction: ($, { id, action, title }) => {
			const conversation = $.props.conversations.find((c) => c.id === id)
			if (conversation === undefined) return $.model
			if (action === "rename") {
				const next = (title ?? "").trim()
				return next === "" || next === conversation.title ? $.model : $.emit(ConversationListEvents.RequestedRename({ id, title: next }))
			}
			const event = eventFor(conversation, action)
			return event === undefined ? $.model : $.emit(event)
		},
		ChangedRenameDraft: ($, { draft }) => ($.model.renaming === null ? $.model : $.evolve({ renaming: { id: $.model.renaming.id, draft } })),
		PressedRenameKey: ($, { key }) => {
			const renaming = $.model.renaming
			if (renaming === null) return $.model
			if (key === "Escape") return $.evolve({ renaming: null })
			if (key !== "Enter") return $.model
			const conversation = $.props.conversations.find((c) => c.id === renaming.id)
			const title = renaming.draft.trim()
			return title === "" || conversation === undefined || title === conversation.title
				? $.evolve({ renaming: null })
				: $.evolve({ renaming: null }).emit(ConversationListEvents.RequestedRename({ id: renaming.id, title }))
		},
		BlurredRename: ($) => {
			const renaming = $.model.renaming
			if (renaming === null) return $.model
			const conversation = $.props.conversations.find((c) => c.id === renaming.id)
			const title = renaming.draft.trim()
			return title === "" || conversation === undefined || title === conversation.title
				? $.evolve({ renaming: null })
				: $.evolve({ renaming: null }).emit(ConversationListEvents.RequestedRename({ id: renaming.id, title }))
		},
		ToggledProject: ($, { project }) =>
			$.evolve({ folded: (all) => (all.includes(project) ? all.filter((p) => p !== project) : [...all, project]) }),
	},
	view: (h, model) => {
		const { conversations, current, now } = h.props
		const timeZone = timeZoneOf(h, h.props.timeZone)
		const projects = h.props.projects ?? []
		const query = model.query.trim()
		const shown = query === "" ? conversations : conversations.filter((c) => matchesQuery(c.title, query))
		const known = new Set(projects.map((p) => p.id))
		const pinned = shown.filter((c) => c.pinned === true)
		const filed = (project: string) => shown.filter((c) => c.pinned !== true && c.project === project)
		const loose = shown.filter((c) => c.pinned !== true && (c.project == null || !known.has(c.project)))
		const open = conversations.find((c) => c.id === model.menuFor)
		const hrefOf = (id: string) => h.props.href.replace(":id", encodeURIComponent(id))
		const menuItems = open === undefined ? [] : [
			{ value: "rename", label: t(h, "conversationList.rename") },
			{ value: open.pinned === true ? "unpin" : "pin", label: open.pinned === true ? t(h, "conversationList.unpin") : t(h, "conversationList.pin") },
			{ value: "share", label: t(h, "conversationList.share") },
			...(projects.length === 0 ? [] : [
				...projects.map((p) => ({ value: `move:${p.id}`, label: p.name, checked: open.project === p.id })),
				...(open.project == null ? [] : [{ value: "move:none", label: t(h, "conversationList.removeFromProject") }]),
			]),
			{ value: "delete", label: t(h, "conversationList.delete") },
		]
		return KitMenu(h, {
			props: {
				open: open !== undefined,
				items: menuItems,
				triggerId: open === undefined ? null : triggerId(open.id),
				side: "bottom",
				align: "end",
				sideOffset: 4,
			},
			onEmit: only({
				RequestedOpen: ({ triggerId: trigger }) => ConversationListMessage.RequestedOpenRowMenu({ trigger }),
				RequestedClose: () => ConversationListMessage.RequestedCloseRowMenu(),
				Picked: ({ value }) => ConversationListMessage.PickedRowMenuItem({ value }),
			}),
			view: (menu) => {
			const row = (conversation: ConversationSummary, nested: boolean) => {
				const renaming = model.renaming?.id === conversation.id ? model.renaming : null
				const isCurrent = conversation.id === current
				return h.li.key(conversation.id).attrs(sx(styles.row, nested && styles.nested, conversationRow)).children(
					renaming !== null
						? h.input
							.key("rename")
							.ref(RenameField)
							.attrs({ type: "text", "aria-label": t(h, "conversationList.chatTitle"), maxlength: "200", ...sx(styles.rename) })
							.value(renaming.draft)
							.on("input", ({ value }) => ConversationListMessage.ChangedRenameDraft({ draft: value }))
							.on("keydown", ({ key }) => (key === "Enter" || key === "Escape" ? ConversationListMessage.PressedRenameKey({ key }) : undefined), { preventDefault: true })
							.on("blur", ConversationListMessage.BlurredRename())
						: h.a.key("link")
							.attrs({ href: hrefOf(conversation.id), "aria-current": isCurrent ? "page" : undefined, title: conversation.title, ...sx(styles.link, isCurrent && styles.current) })
							.children(
								h.span.attrs({ dir: "auto", ...sx(styles.title) }).children(conversation.title),
								conversation.shared === true && h.span.attrs({ title: t(h, "conversationList.shared"), ...sx(styles.shared) }).children(
									Svg(h, "M6.5 9.5a3 3 0 0 0 4.2 0l2.1-2.1a3 3 0 0 0-4.2-4.2l-.8.8M9.5 6.5a3 3 0 0 0-4.2 0L3.2 8.6a3 3 0 0 0 4.2 4.2l.8-.8", 12),
									h.span.attrs(sx(visuallyHidden)).children(t(h, "conversationList.shared")),
								),
							),
					renaming === null && menu.trigger({ element: h.button.key("more").attr("id", triggerId(conversation.id)) })
						.attrs({ "aria-label": t(h, "conversationList.optionsForTitle", { title: conversation.title }), title: t(h, "conversationList.options"), ...sx(styles.more) })
						.children(Svg(h, "M4 8h.01M8 8h.01M12 8h.01", 16)),
				)
			}
			const section = (key: string, label: string, items: ReadonlyArray<ConversationSummary>) =>
				items.length > 0 && h.section.key(key).attrs({ "aria-label": label, ...sx(styles.section) }).children(
					h.h3.attrs(sx(styles.heading)).children(label),
					h.ul.attrs(sx(styles.list)).children(...items.map((c) => row(c, false))),
				)
				const groups = groupByDate(loose, now, timeZone)
				const projectSections = projects.map((project) => {
					const items = filed(project.id).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
					if (query !== "" && items.length === 0) return null
					const folded = model.folded.includes(project.id) && query === ""
					const pageHref = h.props.projectHref?.replace(":id", encodeURIComponent(project.id))
					if (pageHref !== undefined) {
						const here = h.props.currentProject === project.id
						return h.li.key(`project:${project.id}`).children(
							h.div.attrs(sx(styles.projectRow)).children(
								h.button
									.attrs({ type: "button", "aria-expanded": folded ? "false" : "true", "aria-label": t(h, "conversationList.valueChatsInName", { value: (folded ? t(h, "conversationList.show") : t(h, "conversationList.hide")), name: project.name }), title: folded ? t(h, "conversationList.showChats") : t(h, "conversationList.hideChats"), ...sx(styles.fold) })
									.on("click", ConversationListMessage.ToggledProject({ project: project.id }))
									.children(h.span.attrs(sx(styles.caret, !folded && styles.caretOpen)).children(Svg(h, "M6 4l4 4-4 4", 12))),
								h.a
									.attrs({ href: pageHref, "aria-current": here ? "page" : undefined, ...sx(styles.project, styles.projectLink, here && styles.projectCurrent) })
									.children(
										Svg(h, "M2.5 4.5h4l1.5 1.5h5.5v6.5h-11z"),
										h.span.attrs(sx(styles.projectName)).children(project.name),
										h.span.attrs({ "aria-label": countLabel(h, items.length, "chat"), ...sx(styles.count) }).children(formatNumber(items.length)),
									),
							),
							!folded && items.length > 0 && h.ul.attrs(sx(styles.list)).children(...items.map((c) => row(c, true))),
						)
					}
					return h.li.key(`project:${project.id}`).children(
						h.button
							.attrs({ type: "button", "aria-expanded": folded ? "false" : "true", ...sx(styles.project) })
							.on("click", ConversationListMessage.ToggledProject({ project: project.id }))
							.children(
								h.span.attrs(sx(styles.caret, !folded && styles.caretOpen)).children(Svg(h, "M6 4l4 4-4 4", 12)),
								Svg(h, "M2.5 4.5h4l1.5 1.5h5.5v6.5h-11z"),
								h.span.attrs(sx(styles.projectName)).children(project.name),
								h.span.attrs({ "aria-label": countLabel(h, items.length, "chat"), ...sx(styles.count) }).children(formatNumber(items.length)),
							),
						!folded && items.length > 0 && h.ul.attrs(sx(styles.list)).children(...items.map((c) => row(c, true))),
					)
				})
				const popup = open === undefined ? [] : [
					menu.item({ element: h.div, value: "rename" }).attrs(sx(styles.item)).children(Svg(h, "M10 3.5l2.5 2.5M3 13l.5-3 7-7 2.5 2.5-7 7z"), h.span.attrs(sx(styles.itemLabel)).children(t(h, "conversationList.rename"))),
					menu.item({ element: h.div, value: open.pinned === true ? "unpin" : "pin" }).attrs(sx(styles.item)).children(
						Svg(h, "M9.5 2.5l4 4-2 .5-2.5 2.5.5 3-1 1-3-3-3.5 3.5M5.5 9.5l-3-3 1-1 3 .5L9 3.5z"),
						h.span.attrs(sx(styles.itemLabel)).children(open.pinned === true ? t(h, "conversationList.unpin") : t(h, "conversationList.pin")),
					),
					menu.item({ element: h.div, value: "share" }).attrs(sx(styles.item)).children(
						Svg(h, "M8 10V2.5M5 5.5l3-3 3 3M3 9v4.5h10V9"), h.span.attrs(sx(styles.itemLabel)).children(t(h, "conversationList.share")),
					),
					projects.length > 0 && h.div.key("sep-move").attrs({ role: "separator", ...sx(styles.separator) }),
					projects.length > 0 && h.div.key("move-label").attrs({ "aria-hidden": "true", ...sx(styles.groupLabel) }).children(t(h, "conversationList.moveToProject")),
					...projects.map((p) => menu.item({ element: h.div, value: `move:${p.id}` }).attrs({ "aria-label": t(h, "conversationList.moveToName", { name: p.name }), ...sx(styles.item) }).children(
						Svg(h, "M2.5 4.5h4l1.5 1.5h5.5v6.5h-11z"),
						h.span.attrs(sx(styles.itemLabel)).children(p.name),
						open.project === p.id ? h.span.attrs(sx(styles.check)).children(Svg(h, "M3.5 8.5l3 3 6-7")) : h.span.attrs(sx(styles.check)),
					)),
					projects.length > 0 && open.project != null && menu.item({ element: h.div, value: "move:none" }).attrs(sx(styles.item)).children(
						Svg(h, "M4 4l8 8M12 4l-8 8"), h.span.attrs(sx(styles.itemLabel)).children(t(h, "conversationList.removeFromProject")),
					),
					h.div.key("sep-delete").attrs({ role: "separator", ...sx(styles.separator) }),
					menu.item({ element: h.div, value: "delete" }).attrs(sx(styles.item, styles.danger)).children(
						Svg(h, "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.1a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.1"),
						h.span.attrs(sx(styles.itemLabel)).children(t(h, "conversationList.delete")),
					),
				]
				return h.div.attrs(sx(styles.root)).children(
					h.div.attrs({ role: "search", ...sx(styles.searchBox) }).children(
						h.span.attrs(sx(styles.searchIcon)).children(Svg(h, "M11.5 11.5 14 14M12.5 7a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0Z")),
						h.input
							.ref(SearchField)
							.attrs({ type: "search", placeholder: t(h, "conversationList.searchChats"), "aria-label": t(h, "conversationList.searchChats"), autocomplete: "off", ...sx(styles.search) })
							.value(model.query)
							.on("input", ({ value }) => ConversationListMessage.UpdatedQuery({ query: value }))
							.on("keydown", ({ key }) => (key === "Escape" && model.query !== "" ? ConversationListMessage.PressedSearchKey({ key }) : undefined), { preventDefault: true }),
					),
					h.div.attrs(sx(styles.sections)).children(
						conversations.length === 0 && h.p.key("none").attrs(sx(styles.empty)).children(t(h, "conversationList.noChatsYetYour")),
						h.p.key("no-match").attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children(conversations.length > 0 && shown.length === 0 ? t(h, "conversationList.noChatsMatchQuery", { query }) : null),
						conversations.length > 0 && shown.length > 0 && [
									section("pinned", "Pinned", pinned),
									projects.length > 0 && projectSections.some((p) => p !== null) && h.section.key("projects").attrs({ "aria-label": t(h, "conversationList.projects"), ...sx(styles.section) }).children(
										h.h3.attrs(sx(styles.heading)).children(t(h, "conversationList.projects")),
										h.ul.attrs(sx(styles.list)).children(...projectSections),
									),
									...groups.map((group) => section(`date:${group.label}`, group.label, group.items)),
						],
						h.span.key("found").attrs({ role: "status", ...sx(liveRegion.quiet, visuallyHidden) }).children((query !== "" && shown.length > 0) ? countLabel(h, shown.length, "chat") : null),
					),
					menu.positioner(h.div).attrs(sx(styles.positioner)).children(
						menu.popup(h.div).attrs(sx(motionStyles.popup, styles.popup)).children(...popup),
					),
				)
			},
		})
	},
})
