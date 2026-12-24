import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import {
	ActivityFilter,
	type ActivityInboxProps,
	ActivityInboxLogic,
	ActivityInboxMessage,
	type ActivityKind,
	activityShown,
	filterLabels,
	kindsOf,
	verb,
} from "./ActivityInbox.core.ts"
import { relativeTime } from "./domain/Time.ts"
import { Avatar } from "./Glyph.ts"
import { ringRoom } from "./ringRoom.ts"
import { liveRegion, sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, font, leading, motion, space, stroke, density, weight } from "./tokens.stylex.ts"
import { formatNumber } from "./domain/Format.ts"
import { labels } from "./Locale.ts"
import { activityInboxLabels } from "./locale/en/activityInbox.ts"

const { t } = labels(activityInboxLabels)

export { ActivityFilter, ActivityInboxEvents, ActivityInboxProps, ActivityItem, ActivityKind, activityShown } from "./ActivityInbox.core.ts"

// Activity Inbox: everything in a chat aimed at the reader: mentions, replies in threads they're in,
// and reactions to what they wrote. Filters narrow it (each with its unread count), every row says
// who, where and what, and opens the message. A row is read once opened or marked; "Mark all read"
// clears the filter that's showing. The app owns the items and what's read.
//
//   ActivityInbox(h, { props: { items, filter: "all", now },
//     onEmit: only({ RequestedFilter: ..., RequestedMarkRead: ..., RequestedMarkAllRead: ... }) })

const InboxAgent = Agent.contract({
	component: "ActivityInbox",
	message: ActivityInboxMessage,
	id: (props: ActivityInboxProps) => props.agentId ?? "activity",
	label: () => "Activity",
	snapshot: {
		schema: Schema.Struct({
			filter: Schema.String,
			unread: Schema.Number,
			items: Schema.Array(Schema.Struct({ id: Schema.String, what: Schema.String, snippet: Schema.String, unread: Schema.Boolean })),
		}),
		from: (_model: null, props) => {
			const shown = activityShown(props.items, props.filter)
			return { filter: props.filter, unread: shown.filter((i) => i.unread).length, items: shown.slice(0, 20).map((i) => ({ id: i.id, what: verb(i), snippet: i.snippet.slice(0, 160), unread: i.unread })) }
		},
	},
	actions: {
		ClickedFilter: { description: "Show all activity, or only mentions, threads or reactions", consequential: false },
		ClickedMarkRead: { description: "Mark one item read, by id", consequential: false },
		ClickedMarkAllRead: { description: "Mark everything the filter shows read", consequential: false },
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm, paddingInline: space.lg, paddingBlock: space.md },
	filters: { display: "flex", gap: space.xs, overflowX: "auto", scrollbarWidth: "none", minWidth: 0 },
	filter: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 0,
		minBlockSize: { default: 30, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		minInlineSize: { default: null, "@media (pointer: coarse)": density.control },
		justifyContent: "center",
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, color, transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	filterOn: { borderColor: color.fg, backgroundColor: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, color: color.panel },
	filterCount: { fontVariantNumeric: "tabular-nums", opacity: 0.75 },
	markAll: {
		minBlockSize: { default: 30, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	list: { margin: 0, padding: 0, listStyle: "none", overflowY: "auto", overscrollBehavior: "contain", minHeight: 0 },
	item: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "36px minmax(0, 1fr) auto",
		gap: space.md,
		paddingInline: space.lg,
		paddingBlock: space.md,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
	},
	unread: { backgroundColor: { default: tint.infoWash, "@media (hover: hover) and (pointer: fine)": { default: tint.infoWash, ":hover": color.hover } } },
	face: { position: "relative", alignSelf: "start" },
	kindMark: {
		position: "absolute",
		insetInlineEnd: -4,
		insetBlockEnd: -4,
		display: "grid",
		placeItems: "center",
		inlineSize: 18,
		blockSize: 18,
		borderRadius: corner.pill,
		backgroundColor: color.panel,
		boxShadow: `0 0 0 ${stroke.hairline} ${color.line}`,
		fontSize: font.xs,
		lineHeight: leading.solid,
	},
	link: {
		display: "grid",
		// a taller side column (a touch-sized Mark read) leaves the rows their own height, so the
		// clamped snippet doesn't show the top of its third line
		alignContent: "start",
		gap: space.xxs,
		minWidth: 0,
		color: color.fg,
		textDecoration: "none",
		outline: "none",
		// the whole row opens the message
		"::after": { content: "''", position: "absolute", inset: 0 },
	},
	linkFocus: { outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	what: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	whatUnread: { color: color.fg, fontWeight: weight.semibold },
	snippet: { fontSize: font.sm, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflowWrap: "anywhere" },
	side: { position: "relative", zIndex: 1, display: "flex", flexDirection: "column", alignItems: "end", gap: space.xs },
	time: { fontSize: font.xs, color: color.faint, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	dot: { inlineSize: 8, blockSize: 8, borderRadius: corner.pill, backgroundColor: color.info },
	markRead: {
		minBlockSize: { default: 24, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		opacity: { default: 1, "@media (hover: hover) and (pointer: fine)": { default: 0, [stylex.when.ancestor(":hover")]: 1, ":focus-visible": 1 } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	empty: { margin: 0, paddingInline: space.lg, paddingBlock: space.xxl, textAlign: "center", fontSize: font.sm, color: color.muted },
})

const kindGlyph: Record<ActivityKind, string> = { mention: "@", thread: "💬", reaction: "", app: "⚙️" }

export const ActivityInbox = /* @__PURE__ */ Html.component(ActivityInboxLogic).make({
	subscriptions: ($) => [InboxAgent($)],
	view: (h) => {
		const props = h.props
		const shown = activityShown(props.items, props.filter)
		const unread = shown.filter((i) => i.unread).length
		return h.section.attrs({ "aria-label": t(h, "activityInbox.activity"), ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.bar)).children(
				h.div.attrs({ role: "group", "aria-label": t(h, "activityInbox.show"), ...sx(ringRoom, styles.filters) }).children(
					...ActivityFilter.literals.map((f) => {
						const n = props.items.filter((i) => i.unread && kindsOf[f].includes(i.kind)).length
						return h.button.key(f).attrs({ type: "button", "aria-pressed": `${f === props.filter}`, ...sx(styles.filter, f === props.filter && styles.filterOn) })
							.on("click", ActivityInboxMessage.ClickedFilter({ filter: f }))
							.children(filterLabels[f], n > 0 && h.span.attrs({ "aria-label": t(h, "activityInbox.nUnread", { n }), ...sx(styles.filterCount) }).children(formatNumber(n)))
					}),
				),
				h.button.attrs({ type: "button", ...sx(styles.markAll) }).disabled(unread === 0).on("click", ActivityInboxMessage.ClickedMarkAllRead()).children(t(h, "activityInbox.markAllRead")),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children(shown.length === 0 ? props.filter === "all" ? t(h, "activityInbox.nothingYetMentionsReplies") : t(h, "activityInbox.noTolowercaseYet", { toLowerCase: filterLabels[props.filter].toLowerCase() }) : null),
			!(shown.length === 0) && h.ul.attrs({ "aria-label": filterLabels[props.filter], ...sx(styles.list) }).children(
					...shown.map((item) => h.li.key(item.id).attrs(sx(styles.item, item.unread && styles.unread, stylex.defaultMarker())).children(
						h.span.attrs(sx(styles.face)).children(
							Avatar(h, { id: item.actor.id, name: item.actor.name, agent: item.actor.kind !== "person" }, 36),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.kindMark) }).children(item.kind === "reaction" ? (item.emoji ?? "").split(" ")[0] ?? "" : kindGlyph[item.kind]),
						),
						h.a.attrs({ href: item.href, ...sx(styles.link, styles.linkFocus) }).on("click", ActivityInboxMessage.ClickedItem({ id: item.id })).children(
							h.span.attrs(sx(styles.what, item.unread && styles.whatUnread)).children(verb(item)),
							h.span.attrs(sx(styles.snippet)).children(item.snippet),
						),
						h.div.attrs(sx(styles.side)).children(
							h.time.attrs({ datetime: item.at, ...sx(styles.time) }).children(relativeTime(item.at, props.now)),
							item.unread && h.span.attrs({ "aria-label": t(h, "activityInbox.unread"), role: "img", ...sx(styles.dot) }),
							item.unread && h.button.attrs({ type: "button", "aria-label": t(h, "activityInbox.markReadVerb", { verb: verb(item) }), ...sx(styles.markRead) })
								.on("click", ActivityInboxMessage.ClickedMarkRead({ id: item.id })).children(t(h, "activityInbox.markRead")),
						),
					)),
				),
		)
	},
})
