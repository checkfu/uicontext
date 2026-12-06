import { UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Avatar } from "./Glyph.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { Spoken } from "./Spoken.ts"
import { countLabel, localeSource, t } from "./Locale.ts"

// Channel Sidebar: a chat app's list of conversations, in sections: Starred, the reader's own
// sections ("Launch"), Channels, Direct messages, Apps. Each row says what it is (# public, a lock for
// private, a face with a presence dot for a person, two faces for a group, a tile for an app), and
// how much it wants: bold when something's unread, a number only when the reader is mentioned or
// messaged directly. Muted rows stay grey and quiet unless they mention the reader.
//
// Sections fold; a folded section still shows the open conversation and the ones that mention the
// reader. "Unreads" narrows every section to what's unread. Rows drag to another place or section,
// or, focused, move with Alt+Shift+Up and Down. Elsewhere Alt+Up and Alt+Down ask for the previous and
// next conversation (`RequestedOpen`), and with Shift the previous and next unread one. Everything is
// a request: the app owns the sections, their order and where a row's link goes.
//
//   ChannelSidebar(h, { props: { label: "Conversations", sections, current: "design-crit", unreadsOnly },
//     onEmit: { RequestedToggleSection: ..., RequestedUnreadsOnly: ..., RequestedMove: ..., RequestedOpen: ... } })

export const ConversationKind = Schema.Literals(["public", "private", "dm", "group", "app"])
export type ConversationKind = typeof ConversationKind.Type

export const Presence = Schema.Literals(["active", "away", "dnd", "offline"])
export type Presence = typeof Presence.Type

export const SidebarRow = Schema.Struct({
	id: Schema.String,
	/** the channel's name without "#", or the person's name */
	name: Schema.String,
	kind: ConversationKind,
	/** a printed route */
	href: Schema.String,
	/** something new the reader hasn't seen: the name goes bold */
	unread: Schema.optional(Schema.Boolean),
	/** messages aimed at the reader (mentions, or every DM): a number */
	mentions: Schema.optional(Schema.Number),
	/** notifications are off: the row stays grey and plain */
	muted: Schema.optional(Schema.Boolean),
	/** a DM's person: whether they're here */
	presence: Schema.optional(Presence),
	/** a DM's person's status emoji: 🌴 */
	status: Schema.optional(Schema.String),
	/** the reader left a draft here */
	draft: Schema.optional(Schema.Boolean),
	/** a call is going on here: how many are in it */
	live: Schema.optional(Schema.Number),
	/** a group DM's people, for its faces; the first two show */
	people: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String }))),
})
export type SidebarRow = typeof SidebarRow.Type

export const SidebarSection = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	rows: Schema.Array(SidebarRow),
	collapsed: Schema.optional(Schema.Boolean),
})
export type SidebarSection = typeof SidebarSection.Type

export const ChannelSidebarProps = Schema.Struct({
	/** the list's accessible name */
	label: Schema.String,
	sections: Schema.Array(SidebarSection),
	/** the open conversation's id */
	current: Schema.optional(Schema.String),
	/** only unread conversations show */
	unreadsOnly: Schema.optional(Schema.Boolean),
	/** rows can be dragged to a new place */
	movable: Schema.optional(Schema.Boolean),
	/** false: no Unreads toggle over the list, for an app with an Unreads view of its own */
	unreadsFilter: Schema.optional(Schema.Boolean),
	agentId: Schema.optional(Schema.String),
})
export type ChannelSidebarProps = typeof ChannelSidebarProps.Type

const Drop = Schema.Struct({ section: Schema.String, index: Schema.Number })

const ChannelSidebarModel = Schema.Struct({
	/** the row being dragged, and where it would land */
	dragging: Schema.NullOr(Schema.String),
	drop: Schema.NullOr(Drop),
})
type ChannelSidebarModel = typeof ChannelSidebarModel.Type

const ChannelSidebarMessage = UiSchema.TaggedEnum({
	ClickedSection: { section: Schema.String },
	ClickedUnreadsOnly: {},
	StartedDrag: { row: Schema.String },
	EndedDrag: {},
	DraggedOver: { section: Schema.String, index: Schema.Number },
	Dropped: { row: Schema.String, section: Schema.String, index: Schema.Number },
	PressedRowKey: { row: Schema.String, key: Schema.String },
	PressedJumpKey: { key: Schema.String, unread: Schema.Boolean },
})

export const ChannelSidebarEvents = UiSchema.TaggedEnum({
	/** fold or unfold a section */
	RequestedToggleSection: { section: Schema.String, collapsed: Schema.Boolean },
	/** show only unread conversations, or everything */
	RequestedUnreadsOnly: { on: Schema.Boolean },
	/** move a row to `index` in `section` (counted without the row itself) */
	RequestedMove: { row: Schema.String, section: Schema.String, index: Schema.Number },
	/** open a conversation: Alt+Up or Alt+Down asked for the one before or after */
	RequestedOpen: { row: Schema.String, href: Schema.String },
})
export type ChannelSidebarEvents = typeof ChannelSidebarEvents.Type

const DRAG_TYPE = "application/x-conversation"

const isLoud = (row: SidebarRow) => (row.mentions ?? 0) > 0
const isUnread = (row: SidebarRow) => isLoud(row) || (row.unread === true && row.muted !== true)

/** The rows a section shows: all of them, or when folded or narrowed, the open one and what's unread. */
export const shownRows = (section: SidebarSection, props: Pick<ChannelSidebarProps, "current" | "unreadsOnly">) =>
	props.unreadsOnly === true || section.collapsed === true
		? section.rows.filter((r) => r.id === props.current || (props.unreadsOnly === true ? isUnread(r) : isLoud(r) || isUnread(r)))
		: section.rows

/** Every row the reader can reach, in order: Alt+Up and Alt+Down walk this list. */
const visibleRows = (props: ChannelSidebarProps) => props.sections.flatMap((s) => shownRows(s, props))

const findRow = (props: ChannelSidebarProps, id: string) => {
	for (const section of props.sections) {
		const index = section.rows.findIndex((r) => r.id === id)
		if (index >= 0) return { section, index, row: section.rows[index]! }
	}
	return undefined
}

const SidebarAgent = Agent.contract({
	component: "ChannelSidebar",
	message: ChannelSidebarMessage,
	id: (props: ChannelSidebarProps) => props.agentId ?? `sidebar:${props.label}`,
	label: (_model: ChannelSidebarModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			current: Schema.NullOr(Schema.String),
			unreadsOnly: Schema.Boolean,
			sections: Schema.Array(Schema.Struct({
				id: Schema.String,
				label: Schema.String,
				collapsed: Schema.Boolean,
				rows: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, kind: Schema.String, unread: Schema.Boolean, mentions: Schema.Number, muted: Schema.Boolean })),
			})),
		}),
		from: (_model, props) => ({
			current: props.current ?? null,
			unreadsOnly: props.unreadsOnly === true,
			sections: props.sections.map((s) => ({
				id: s.id,
				label: s.label,
				collapsed: s.collapsed === true,
				rows: s.rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, unread: r.unread === true, mentions: r.mentions ?? 0, muted: r.muted === true })),
			})),
		}),
	},
	actions: {
		ClickedSection: { description: "Fold or unfold a section, by its id", consequential: false },
		ClickedUnreadsOnly: { description: "Show only unread conversations, or everything again", consequential: false },
		Dropped: {
			description: "Move a conversation (row id) to a section at an index",
			enabled: (_model, props) => props.movable === true,
			check: (_model, props, m: { readonly row: string; readonly section: string }) =>
				findRow(props, m.row) === undefined ? `There's no conversation ${m.row}.`
					: props.sections.some((s) => s.id === m.section) ? undefined : `There's no section ${m.section}.`,
		},
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	filter: { display: "flex", alignItems: "center", gap: space.sm, paddingInline: space.xs },
	unreads: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 600,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, color, transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	unreadsOn: { borderColor: color.fg, backgroundColor: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, color: color.panel },
	section: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0 },
	heading: { margin: 0, fontSize: "inherit", fontWeight: "inherit" },
	header: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		inlineSize: "100%",
		minBlockSize: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 600,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	headerDrop: { backgroundColor: color.selected },
	chevron: {
		flexShrink: 0,
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	chevronClosed: { transform: { default: "rotate(-90deg)", ":dir(rtl)": "rotate(90deg)" } },
	list: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0, listStyle: "none" },
	item: { position: "relative", minWidth: 0 },
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minWidth: 0,
		minBlockSize: { default: `calc(${density.row} - 6px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderRadius: corner.control,
		color: color.muted,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		fontSize: font.sm,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		WebkitTapHighlightColor: "transparent",
	},
	rowUnread: { color: color.fg, fontWeight: 650 },
	rowMuted: { color: color.faint },
	rowCurrent: {
		color: color.fg,
		backgroundColor: { default: color.selected, "@media (hover: hover) and (pointer: fine)": { default: color.selected, ":hover": color.selected } },
	},
	rowDragging: { opacity: 0.4 },
	// where a dragged row would land: a line above the row it would go before
	dropLine: {
		"::before": {
			content: "''",
			position: "absolute",
			insetInline: space.md,
			insetBlockStart: -1,
			blockSize: 2,
			borderRadius: corner.pill,
			backgroundColor: color.info,
		},
	},
	hash: { "::before": { content: "'#'" } },
	icon: { position: "relative", display: "grid", placeItems: "center", flexShrink: 0, inlineSize: 20, blockSize: 20, color: "inherit", fontSize: 15, lineHeight: 1 },
	// two faces offset on the diagonal, the front one ringed in the sidebar's background; one initial each, so both read
	faces: { position: "relative", flexShrink: 0, inlineSize: 24, blockSize: 24 },
	faceBack: { position: "absolute", insetBlockStart: 0, insetInlineStart: 0, display: "grid" },
	faceFront: { position: "absolute", insetBlockEnd: 0, insetInlineEnd: 0, display: "grid", borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.raised}` },
	presence: {
		position: "absolute",
		insetInlineEnd: -2,
		insetBlockEnd: -2,
		boxSizing: "border-box",
		inlineSize: 9,
		blockSize: 9,
		borderRadius: corner.pill,
		boxShadow: `0 0 0 2px ${color.raised}`,
	},
	active: { backgroundColor: color.success },
	away: { backgroundColor: color.raised, borderWidth: 1.5, borderStyle: "solid", borderColor: color.faint },
	dnd: { backgroundColor: color.danger },
	offline: { backgroundColor: color.raised, borderWidth: 1.5, borderStyle: "solid", borderColor: color.lineStrong },
	name: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	status: { flexShrink: 0, fontSize: 13, lineHeight: 1 },
	trailing: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0, marginInlineStart: "auto" },
	count: {
		boxSizing: "border-box",
		minInlineSize: 20,
		blockSize: 18,
		paddingInline: 6,
		borderRadius: corner.pill,
		backgroundColor: color.danger,
		color: color.panel,
		fontSize: 11,
		fontWeight: 700,
		lineHeight: "18px",
		textAlign: "center",
		fontVariantNumeric: "tabular-nums",
	},
	glyph: { flexShrink: 0, color: color.faint },
	// a call going on: a headphones glyph and the count, in the color of something live
	live: { display: "inline-flex", alignItems: "center", gap: 2, paddingInline: 5, blockSize: 18, borderRadius: corner.pill, backgroundColor: `color-mix(in srgb, ${color.success} 16%, transparent)`, color: color.success, fontSize: 11, fontWeight: 700, fontVariantNumeric: "tabular-nums" },
	liveGlyph: { color: color.success },
	empty: { margin: 0, paddingInline: space.md, paddingBlock: space.lg, fontSize: font.sm, color: color.muted },
})

const glyphs = {
	lock: "M5 7V5a3 3 0 0 1 6 0v2M4 7h8v6H4z",
	muted: "M6.5 13a1.5 1.5 0 0 0 3 0M3 3l10 10M5.5 4.6A3.5 3.5 0 0 1 11.5 7v2.5l1 1.5h-6M4.5 7v2.5l-1 1.5h4",
	draft: "M9.8 3.4l2.8 2.8M2.8 13.2l.6-3 7.1-7.1a1.4 1.4 0 0 1 2 0l.8.8a1.4 1.4 0 0 1 0 2l-7.1 7.1-3.4.2Z",
	chevron: "m4 6 4 4 4-4",
	live: "M3 9.5V8a5 5 0 0 1 10 0v1.5M3 9.5v2a1 1 0 0 0 1 1h1v-4H4a1 1 0 0 0-1 1Zm10 0v2a1 1 0 0 1-1 1h-1v-4h1a1 1 0 0 1 1 1Z",
}
const Glyph16 = <M>(h: Html.H<M>, d: string, style?: stylex.StyleXStyles) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.glyph, style) })
		.children(h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))

const presenceWords: Record<Presence, string> = { active: "active", away: "away", dnd: "notifications paused", offline: "offline" }

/** A person's presence as a dot: filled green when active, a hollow ring when away, red when paused. */
export const PresenceDot = <M>(h: Html.H<M>, presence: Presence, style?: stylex.StyleXStyles) =>
	h.span.attrs({ "aria-hidden": "true", ...sx(styles.presence, styles[presence], style) })

/** A row's icon: what kind of conversation it is. */
export const ConversationIcon = <M>(h: Html.H<M>, row: Pick<SidebarRow, "id" | "name" | "kind" | "presence" | "people">) => {
	switch (row.kind) {
		case "public":
			// drawn, not text: the row's name is the channel's, without the mark
			return h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon, styles.hash) })
		case "private":
			return h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(Glyph16(h, glyphs.lock))
		case "dm":
			return h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(
				Avatar(h, { id: row.id, name: row.name }, 20),
				row.presence !== undefined && PresenceDot(h, row.presence),
			)
		case "group": {
			const [a, b] = row.people ?? []
			return h.span.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(
				a !== undefined && h.span.attrs(sx(styles.faceBack)).children(Avatar(h, { id: a.id, name: a.name.split(" ")[0] ?? a.name }, 16)),
				b !== undefined && h.span.attrs(sx(styles.faceFront)).children(Avatar(h, { id: b.id, name: b.name.split(" ")[0] ?? b.name }, 16)),
			)
		}
		case "app":
			return h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(Avatar(h, { id: row.id, name: row.name, agent: true }, 20))
	}
}

/** "Design crit, 2 mentions, muted": what a row says to a screen reader. */
// in the order the row shows: the name, then its count, then the rest
const spoken = (from: object, row: SidebarRow) => [
	row.name,
	(row.mentions ?? 0) > 0 ? (row.kind === "dm" || row.kind === "group" ? `${row.mentions} new` : countLabel(from, row.mentions!, "mention")) : row.unread === true ? "unread" : null,
	row.kind === "public" ? "channel" : row.kind === "private" ? "private channel" : null,
	row.kind === "dm" && row.presence !== undefined ? presenceWords[row.presence] : null,
	row.muted === true ? "muted" : null,
	row.draft === true ? "draft" : null,
	(row.live ?? 0) > 0 ? `call going on, ${row.live} in it` : null,
].filter((p) => p !== null).join(", ")

export const ChannelSidebar = Html.component({
	name: "ChannelSidebar",
	props: ChannelSidebarProps,
	model: ChannelSidebarModel,
	message: ChannelSidebarMessage,
	events: ChannelSidebarEvents,
	reads: { locale: localeSource },
	restore: () => ({ dragging: null, drop: null }),
}).make({
	init: () => ({ dragging: null, drop: null }),
	subscriptions: ($) => [
		SidebarAgent($),
		// Alt+Up and Alt+Down move between conversations from anywhere, as long as nothing else took the key
		HtmlSubscription.onDocument("keydown", ({ key, alt, shift, ctrl, meta, defaultPrevented, composing }) =>
			alt && !ctrl && !meta && !defaultPrevented && !composing && (key === "ArrowUp" || key === "ArrowDown")
				? ChannelSidebarMessage.PressedJumpKey({ key, unread: shift })
				: undefined, { preventDefault: true }),
	],
	update: {
		ClickedSection: ($, { section }) => {
			const found = $.props.sections.find((s) => s.id === section)
			return found === undefined ? $.model : $.emit(ChannelSidebarEvents.RequestedToggleSection({ section, collapsed: found.collapsed !== true }))
		},
		ClickedUnreadsOnly: ($) => $.emit(ChannelSidebarEvents.RequestedUnreadsOnly({ on: $.props.unreadsOnly !== true })),
		StartedDrag: ($, { row }) => ($.props.movable === true ? $.evolve({ dragging: row, drop: null }) : $.model),
		EndedDrag: ($) => $.evolve({ dragging: null, drop: null }),
		DraggedOver: ($, { section, index }) =>
			$.model.dragging === null || ($.model.drop?.section === section && $.model.drop.index === index) ? $.model : $.evolve({ drop: { section, index } }),
		Dropped: ($, { row, section, index }) => {
			const from = findRow($.props, row)
			if ($.props.movable !== true || from === undefined || !$.props.sections.some((s) => s.id === section)) return $.evolve({ dragging: null, drop: null })
			// the index is where the row lands among the others, so a row dropped below itself shifts up one
			const at = from.section.id === section && index > from.index ? index - 1 : index
			if (from.section.id === section && at === from.index) return $.evolve({ dragging: null, drop: null })
			return $.evolve({ dragging: null, drop: null }).emit(ChannelSidebarEvents.RequestedMove({ row, section, index: at }))
		},
		PressedRowKey: ($, { row, key }) => {
			const from = findRow($.props, row)
			if ($.props.movable !== true || from === undefined) return $.model
			const index = from.index + (key === "ArrowUp" ? -1 : 1)
			return index < 0 || index >= from.section.rows.length
				? $.model
				: $.emit(ChannelSidebarEvents.RequestedMove({ row, section: from.section.id, index }))
		},
		PressedJumpKey: ($, { key, unread }) => {
			const rows = visibleRows($.props)
			if (rows.length === 0) return $.model
			const at = rows.findIndex((r) => r.id === $.props.current)
			const step = key === "ArrowUp" ? -1 : 1
			for (let i = 1; i <= rows.length; i++) {
				const next = rows[(at + step * i + rows.length * 2) % rows.length]!
				if (!unread || isUnread(next)) return next.id === $.props.current ? $.model : $.emit(ChannelSidebarEvents.RequestedOpen({ row: next.id, href: next.href }))
			}
			return $.model
		},
	},
	view: (h, model) => {
		const props = h.props
		const all = props.sections.flatMap((s) => shownRows(s, props))
		const dropLine = (section: string, index: number) => model.drop?.section === section && model.drop.index === index
		return h.div.attrs(sx(styles.root)).children(
			props.unreadsFilter !== false && h.div.attrs(sx(styles.filter)).children(
				h.button.attrs({ type: "button", "aria-pressed": `${props.unreadsOnly === true}`, ...sx(styles.unreads, props.unreadsOnly && styles.unreadsOn) })
					.on("click", ChannelSidebarMessage.ClickedUnreadsOnly())
					.children(t(h, "channelSidebar.unreads")),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children((props.unreadsOnly === true && all.length === 0) ? t(h, "channelSidebar.youReAllCaught") : null),
			h.nav.attrs({ "aria-label": props.label, ...sx(styles.root) }).children(
				...props.sections.map((section) => {
					const rows = shownRows(section, props)
					if (props.unreadsOnly === true && rows.length === 0) return null
					const collapsed = section.collapsed === true
					const listId = h.id(`section-${section.id}`)
					const header = h.button.attrs({
						type: "button",
						"aria-expanded": `${!collapsed}`,
						"aria-controls": listId,
						...sx(styles.header, model.dragging !== null && dropLine(section.id, section.rows.length) && styles.headerDrop),
					}).on("click", ChannelSidebarMessage.ClickedSection({ section: section.id }))
					const headerDrop = props.movable === true
						? header
							.dropTarget({ accepts: [DRAG_TYPE], dropEffect: "move" })
							.on("dragover", ChannelSidebarMessage.DraggedOver({ section: section.id, index: section.rows.length }))
							.on("drop", ({ data }) => data[DRAG_TYPE] === undefined ? undefined : ChannelSidebarMessage.Dropped({ row: data[DRAG_TYPE], section: section.id, index: section.rows.length }))
						: header
					return h.section.key(section.id).attrs(sx(styles.section)).children(
						h.h3.attrs(sx(styles.heading)).children(headerDrop.children(
							Glyph16(h, glyphs.chevron, collapsed ? styles.chevronClosed : styles.chevron),
							section.label,
						)),
						h.ul.attrs({ id: listId, "aria-label": section.label, ...sx(styles.list) }).children(
							...rows.map((row) => {
								const index = section.rows.findIndex((r) => r.id === row.id)
								const current = row.id === props.current
								const unread = row.unread === true && row.muted !== true
								const link = h.a.attrs({
									href: row.href,
									"aria-current": current ? "page" : undefined,
									...sx(styles.row, unread && styles.rowUnread, row.muted === true && !isLoud(row) && styles.rowMuted, current && styles.rowCurrent,
										model.dragging === row.id && styles.rowDragging),
								})
								const moving = props.movable === true
									? link
										.draggable({ [DRAG_TYPE]: row.id }, { effectAllowed: "move" })
										.on("dragstart", ChannelSidebarMessage.StartedDrag({ row: row.id }))
										.on("dragend", ChannelSidebarMessage.EndedDrag())
										.dropTarget({ accepts: [DRAG_TYPE], dropEffect: "move" })
										.on("dragover", ({ y, height }) => ChannelSidebarMessage.DraggedOver({ section: section.id, index: y > height / 2 ? index + 1 : index }))
										.on("drop", ({ data, y, height }) => data[DRAG_TYPE] === undefined ? undefined
											: ChannelSidebarMessage.Dropped({ row: data[DRAG_TYPE], section: section.id, index: y > height / 2 ? index + 1 : index }))
										.on("keydown", ({ key, alt, shift }) => alt && shift && (key === "ArrowUp" || key === "ArrowDown")
											? ChannelSidebarMessage.PressedRowKey({ row: row.id, key })
											: undefined, { preventDefault: true })
									: link
								return h.li.key(row.id).attrs(sx(styles.item, model.dragging !== null && model.dragging !== row.id && dropLine(section.id, index) && styles.dropLine)).children(
									moving.children(...Spoken(h, spoken(h, row),
										ConversationIcon(h, row),
										h.span.attrs({ dir: "auto", ...sx(styles.name) }).children(row.name),
										// keeps the name and the count apart as words; the flex row drops it
										" ",
										row.status !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.status) }).children(row.status),
										h.span.attrs(sx(styles.trailing)).children(
											(row.live ?? 0) > 0 && h.span.attrs({ "aria-hidden": "true", ...sx(styles.live) }).children(Glyph16(h, glyphs.live, styles.liveGlyph), String(row.live)),
											row.draft === true && !current && Glyph16(h, glyphs.draft),
											row.muted === true && Glyph16(h, glyphs.muted),
											isLoud(row) && h.span.attrs({ "aria-hidden": "true", ...sx(styles.count) }).children((row.mentions ?? 0) > 99 ? "99+" : String(row.mentions)),
										),
									)),
								)
							}),
						),
					)
				}),
			),
		)
	},
})
