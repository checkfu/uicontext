import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button, buttonStyle } from "../../Button.ts"
import { formatNumber } from "../../domain/Format.ts"
import { Avatar } from "../../Glyph.ts"
import { Popover, PopoverTrigger } from "../../Popover.ts"
import { SegmentedControl } from "../../SegmentedControl.ts"
import { sx, liveRegion, visuallyHidden } from "../../Sx.ts"
import { tint } from "../../tints.stylex.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../tokens.stylex.ts"
import { PathIcon, atIcon, bellIcon, checkIcon } from "./Icons.ts"
import { given, localeOf, localeSource, timeZoneOf } from "../../Locale.ts"
import { Notice } from "../../domain/Saas.ts"

export { Notice } from "../../domain/Saas.ts"

// The notification center: a bell in the header with the unread count, opening a panel of what
// happened, newest first, grouped by day. Tabs narrow it to unread or mentions. Opening one follows
// its link and marks it read; each row's dot marks it read or unread without opening it, and Mark
// all read clears the count. An empty tab says so and why. Times read "5m", "3h", then the time of day.


export const NotificationCenterProps = /* @__PURE__ */ Schema.Struct({
	notices: Schema.Array(Notice),
	/** the app's instant, ISO: days and times are counted from it */
	now: Schema.String,
	timeZone: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
	settingsHref: Schema.String,
	/** start open, for a picture of it */
	initialOpen: Schema.optional(Schema.Boolean),
})
export type NotificationCenterProps = typeof NotificationCenterProps.Type

const Tab = /* @__PURE__ */ Schema.Literals(["all", "unread", "mentions"])

export const NotificationCenterMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledPanel: { open: Schema.Boolean },
	PickedTab: { tab: Schema.String },
	ClickedNotice: { id: Schema.String },
	ClickedReadDot: { id: Schema.String, read: Schema.Boolean },
	ClickedMarkAll: {},
})

export const NotificationCenterEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** mark these read or unread */
	RequestedRead: { ids: Schema.Array(Schema.String), read: Schema.Boolean },
})

const DAY = 86_400_000

/** The calendar day of an instant in a zone, as "2026-12-01". */
const dayKey = (iso: string, timeZone?: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso))

/** "Today", "Yesterday", a weekday within the week, then a date, with the year once it isn't this one. */
export const dayLabel = (iso: string, now: string, options: { readonly timeZone?: string; readonly locale?: string } = {}) => {
	const today = dayKey(now, options.timeZone)
	const day = dayKey(iso, options.timeZone)
	const days = Math.round((Date.parse(today) - Date.parse(day)) / DAY)
	if (days <= 0) return "Today"
	if (days === 1) return "Yesterday"
	return new Intl.DateTimeFormat(options.locale, { timeZone: options.timeZone, ...(days < 7 ? { weekday: "long" } : { month: "long", day: "numeric", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) }) }).format(new Date(iso))
}

/** "now", "5m", "3h"; older ones sit under their day's heading, so they show the time of day. */
export const shortTime = (iso: string, now: string, options: { readonly timeZone?: string; readonly locale?: string } = {}) => {
	const ms = Date.parse(now) - Date.parse(iso)
	if (ms < 60_000) return "now"
	if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m`
	if (ms < DAY) return `${Math.floor(ms / 3_600_000)}h`
	return new Intl.DateTimeFormat(options.locale, { timeZone: options.timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso))
}

const phone = "@media (max-width: 520px)"

const styles = stylex.create({
	bell: { position: "relative" },
	count: {
		position: "absolute",
		top: -4,
		insetInlineEnd: -4,
		minWidth: 18,
		height: 18,
		paddingInline: 5,
		boxSizing: "border-box",
		display: "grid",
		placeItems: "center",
		borderRadius: corner.pill,
		backgroundColor: color.danger,
		color: color.accentFg,
		fontSize: font.xs,
		fontWeight: weight.semibold,
		fontVariantNumeric: "tabular-nums",
		boxShadow: `0 0 0 2px ${color.panel}`,
		pointerEvents: "none",
	},
	// on a phone the panel is a sheet along the bottom edge, in thumb reach, whatever the bell's place
	panel: {
		width: { default: 400, [phone]: "auto" },
		// null here would drop the placement's own anchors, as later styles win
		top: { default: "anchor(bottom)", [phone]: "auto" },
		bottom: { default: "auto", [phone]: 0 },
		insetInlineStart: { default: "auto", [phone]: 0 },
		insetInlineEnd: { default: "anchor(self-end)", [phone]: 0 },
		marginTop: { default: space.xs, [phone]: 0 },
		positionTryFallbacks: { default: "flip-block, flip-inline", [phone]: "none" },
		transformOrigin: { default: null, [phone]: "bottom center" },
		maxWidth: { default: "calc(100vw - 16px)", [phone]: "none" },
		maxHeight: { default: "min(72dvh, 560px)", [phone]: "85dvh" },
		borderEndStartRadius: { default: null, [phone]: 0 },
		borderEndEndRadius: { default: null, [phone]: 0 },
		borderBlockEndWidth: { default: null, [phone]: 0 },
		paddingBlockStart: 0,
		paddingInline: 0,
		paddingBlockEnd: { default: 0, [phone]: "env(safe-area-inset-bottom, 0px)" },
		display: "flex",
		flexDirection: "column",
		overflow: "hidden",
	},
	head: { display: "grid", gap: space.md, padding: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	headTop: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	body: { overflowY: "auto", overscrollBehavior: "contain", flexGrow: 1 },
	day: {
		position: "sticky",
		top: 0,
		zIndex: 1,
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.lg,
		fontSize: font.xs,
		fontWeight: weight.semibold,
		color: color.muted,
		backgroundColor: color.overlay,
	},
	list: { margin: 0, padding: 0, listStyle: "none" },
	item: { position: "relative", display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", gap: space.md, paddingBlock: space.md, paddingInline: space.lg, alignItems: "start" },
	unreadItem: { backgroundColor: tint.infoWash },
	link: {
		display: "grid",
		gap: space.xs,
		minWidth: 0,
		color: color.fg,
		textDecoration: "none",
		fontSize: font.sm,
		lineHeight: leading.body,
		outline: "none",
		// the whole row is the link's target
		"::after": { content: '""', position: "absolute", inset: 0 },
	},
	itemFocus: { outline: { default: "none", ":has(a:focus-visible)": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`, backgroundColor: { default: null, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } } },
	sentence: { overflowWrap: "anywhere" },
	name: { fontWeight: weight.semibold },
	target: { fontWeight: weight.medium },
	excerpt: { color: color.muted, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" },
	time: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	side: { position: "relative", zIndex: 1, display: "grid", justifyItems: "end", gap: space.sm },
	dot: {
		display: "grid",
		placeItems: "center",
		width: { default: 20, "@media (pointer: coarse)": 36 },
		height: { default: 20, "@media (pointer: coarse)": 36 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	dotMark: { width: 8, height: 8, borderRadius: corner.pill, borderWidth: 1.5, borderStyle: "solid", borderColor: color.lineStrong },
	dotUnread: { backgroundColor: color.info, borderColor: color.info },
	empty: { display: "grid", justifyItems: "center", gap: space.sm, paddingBlock: 48, paddingInline: space.xl, textAlign: "center" },
	emptyIcon: { display: "grid", placeItems: "center", width: 44, height: 44, borderRadius: corner.pill, backgroundColor: color.raised, color: color.muted },
	emptyTitle: { margin: 0, fontWeight: weight.medium, fontSize: font.base },
	emptyHint: { margin: 0, fontSize: font.sm, color: color.muted, maxWidth: "32ch" },
	foot: { display: "flex", justifyContent: "center", padding: space.sm, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
})

const emptyCopy = {
	all: ["No notifications yet", "When someone assigns you, mentions you or replies, it shows here."],
	unread: ["You’re all caught up", "Nothing new since you last looked."],
	mentions: ["No mentions", "When someone @mentions you, it shows here."],
} as const

export const NotificationCenter = /* @__PURE__ */ Html.component({
	name: "NotificationCenter",
	props: NotificationCenterProps,
	model: Schema.Struct({ open: Schema.Boolean, tab: Tab }),
	message: NotificationCenterMessage,
	events: NotificationCenterEvents,
	reads: { locale: localeSource },
}).make({
	init: ($) => ({ open: $.props.initialOpen === true, tab: "all" as const }),
	update: {
		ToggledPanel: ($, { open }) => $.evolve({ open }),
		PickedTab: ($, { tab }) => $.evolve({ tab: tab === "unread" || tab === "mentions" ? tab : "all" }),
		ClickedNotice: ($, { id }) => ($.props.notices.find((n) => n.id === id)?.read === false ? $.emit(NotificationCenterEvents.RequestedRead({ ids: [id], read: true })) : $.model),
		ClickedReadDot: ($, { id, read }) => $.emit(NotificationCenterEvents.RequestedRead({ ids: [id], read })),
		ClickedMarkAll: ($) => {
			const ids = $.props.notices.filter((n) => !n.read).map((n) => n.id)
			return ids.length === 0 ? $.model : $.emit(NotificationCenterEvents.RequestedRead({ ids, read: true }))
		},
	},
	view: (h, { open, tab }) => {
		const props = h.props
		const zone = { ...given("timeZone", timeZoneOf(h, props.timeZone)), ...given("locale", localeOf(h, props.locale)) }
		const unread = props.notices.filter((n) => !n.read).length
		const shown = [...props.notices]
			.filter((n) => (tab === "unread" ? !n.read : tab === "mentions" ? n.mention === true : true))
			.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
		const days: Array<{ label: string; notices: Array<Notice> }> = []
		for (const notice of shown) {
			const label = dayLabel(notice.at, props.now, zone)
			const last = days.at(-1)
			if (last?.label === label) last.notices.push(notice)
			else days.push({ label, notices: [notice] })
		}
		const [emptyTitle, emptyHint] = emptyCopy[tab]
		const label = unread === 0 ? "Notifications" : `Notifications, ${formatNumber(unread)} unread`
		return h.div.attrs(sx(styles.bell)).children(
			PopoverTrigger(h, { target: "notification-center", style: buttonStyle({ emphasis: "ghost", iconOnly: true }) })
				.attrs({ "aria-label": label, "aria-expanded": open ? "true" : "false" })
				.children(PathIcon(h, bellIcon, 18), unread > 0 && h.span.attrs({ "aria-hidden": "true", ...sx(styles.count) }).children(unread > 99 ? "99+" : String(unread))),
			Popover(h, {
				id: "notification-center",
				open,
				side: "bottom", align: "end",
				label: "Notifications",
				style: styles.panel,
				onOpenChange: (open) => NotificationCenterMessage.ToggledPanel({ open }),
				children: [
					h.div.attrs(sx(styles.head)).children(
						h.div.attrs(sx(styles.headTop)).children(
							h.h2.attrs(sx(styles.title)).children("Notifications"),
							Button(h, { size: "sm", emphasis: "ghost" }).disabled(unread === 0).on("click", NotificationCenterMessage.ClickedMarkAll()).children(PathIcon(h, checkIcon, 14), "Mark all read"),
						),
						SegmentedControl(h, {
							label: "Show",
							size: "sm",
							fullWidth: true,
							value: tab,
							options: [{ value: "all", label: "All" }, { value: "unread", label: unread === 0 ? "Unread" : `Unread (${unread})` }, { value: "mentions", label: "Mentions" }],
							onChange: (tab) => NotificationCenterMessage.PickedTab({ tab }),
						}),
					),
					h.div.attrs({ tabindex: "-1", ...sx(styles.body) }).children(
						h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children(
									shown.length === 0 ? [h.span.attrs(sx(styles.emptyIcon)).children(PathIcon(h, tab === "unread" ? checkIcon : tab === "mentions" ? atIcon : bellIcon, 20)),
									h.p.attrs(sx(styles.emptyTitle)).children(emptyTitle),
									h.p.attrs(sx(styles.emptyHint)).children(emptyHint)] : null,
								),
								!(shown.length === 0) && days.map((day) =>
									h.section.key(day.label).attrs({ "aria-label": day.label }).children(
										h.h3.attrs(sx(styles.day)).children(day.label),
										h.ul.attrs(sx(styles.list)).children(
											day.notices.map((n) =>
												h.li.key(n.id).attrs(sx(styles.item, styles.itemFocus, !n.read && styles.unreadItem)).children(
													Avatar(h, n.actor, 28),
													h.a.attrs({ href: n.href, ...sx(styles.link) }).on("click", NotificationCenterMessage.ClickedNotice({ id: n.id })).children(
														h.span.attrs(sx(styles.sentence)).children(
															!n.read && h.span.attrs(sx(visuallyHidden)).children("Unread: "),
															h.span.attrs(sx(styles.name)).children(n.actor.name),
															` ${n.action} `,
															h.span.attrs(sx(styles.target)).children(n.target),
														),
														n.excerpt !== undefined && h.span.attrs(sx(styles.excerpt)).children(`“${n.excerpt}”`),
													),
													h.div.attrs(sx(styles.side)).children(
														h.time.attrs({ datetime: n.at, ...sx(styles.time) }).children(shortTime(n.at, props.now, zone)),
														h.button
															.attrs({ type: "button", "aria-label": n.read ? "Mark as unread" : "Mark as read", title: n.read ? "Mark as unread" : "Mark as read", ...sx(styles.dot) })
															.on("click", NotificationCenterMessage.ClickedReadDot({ id: n.id, read: !n.read }))
															.children(h.span.attrs(sx(styles.dotMark, !n.read && styles.dotUnread))),
													),
												),
											),
										),
									),
								),
					),
					h.div.attrs(sx(styles.foot)).children(h.a.attrs({ href: props.settingsHref, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Notification settings")),
				],
			}),
		)
	},
})
