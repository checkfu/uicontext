import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { safeArea } from "./safeArea.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { workspaceRailLabels } from "./locale/en/workspaceRail.ts"

const { t } = labels(workspaceRailLabels)

// Workspace Rail: the narrow strip at the far edge of a chat app: the workspaces you belong to, then
// the app's top places (Home, DMs, Activity), each an icon with its name on hover. Only direct
// attention earns a number (mentions, DMs); anything else unread is a dot. On a phone the same
// places become a tab bar along the bottom (`TabBar`). Both are links, so the app's routes own
// where they go.
//
//   WorkspaceRail(h, { label: "Northwind Labs", workspaces, places, current: "home",
//     footer: Avatar(h, { id: me.id, name: me.name }, 28) })
//   TabBar(h, { label: "Northwind Labs", places, current: "home" })

export type RailIcon = "home" | "dms" | "activity" | "files" | "saved" | "more" | "you" | "search" | "plus" | "docs" | "settings"

const icons: Record<RailIcon, string> = {
	home: "M3.5 10.5 12 4l8.5 6.5M5.5 9v10.5h5v-5h3v5h5V9",
	dms: "M4 5.5h16v10H9.5L5 19.5v-4H4z",
	activity: "M18 15.5V11a6 6 0 1 0-12 0v4.5L4.5 17.5h15zM10 20.5a2 2 0 0 0 4 0",
	files: "M6.5 3.5h7l4 4v13h-11zM13.5 3.5v4h4",
	saved: "M7 3.5h10v17l-5-3.5-5 3.5z",
	more: "M6 12h.01M12 12h.01M18 12h.01",
	you: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 8.5a7.5 7.5 0 0 1 15 0",
	search: "m20 20-4.2-4.2M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
	plus: "M12 5v14M5 12h14",
	docs: "M4.5 5.5c2.5-1 5-1 7.5.5 2.5-1.5 5-1.5 7.5-.5v13c-2.5-1-5-1-7.5.5-2.5-1.5-5-1.5-7.5-.5zM12 6v13",
	settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",
}

export const RailIconView = <M>(h: Html.H<M>, name: RailIcon, size = 20) =>
	h.svg.attrs({
		width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
		"stroke-width": name === "more" ? "3" : "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
	}).children(h.path.attrs({ d: icons[name] }))

/** A place in the app: Home, DMs, Activity. */
export interface RailPlace {
	readonly id: string
	readonly label: string
	/** a printed route */
	readonly href: string
	readonly icon: RailIcon
	/** direct attention (mentions, DMs): a number on the icon */
	readonly count?: number | undefined
	/** something unread that isn't aimed at the reader: a dot */
	readonly unread?: boolean | undefined
}

/** A workspace the reader belongs to. */
export interface RailWorkspace {
	readonly id: string
	readonly name: string
	readonly href: string
	/** one or two letters for its tile */
	readonly mark: string
	readonly count?: number | undefined
	readonly unread?: boolean | undefined
}

const countText = (n: number) => (n > 99 ? "99+" : String(n))
const spoken = (label: string, place: { readonly count?: number | undefined; readonly unread?: boolean | undefined }) =>
	(place.count ?? 0) > 0 ? `${label}, ${place.count} new` : place.unread === true ? `${label}, unread` : label

// Inside the app frame (AppShell), a narrow frame turns the rail into the phone's tab bar: the places
// in a row along the bottom, the account last; the workspaces step aside.
const phone = "@container shell (max-width: 639px)"

const styles = stylex.create({
	// marks and counts are drawn, not text: each link's name already says them, in words
	drawn: { "::before": { content: "attr(data-mark)" } },
	rail: {
		boxSizing: "border-box",
		display: "flex",
		flexDirection: { default: "column", [phone]: "row" },
		alignItems: "center",
		gap: { default: space.md, [phone]: 0 },
		inlineSize: { default: 64, [phone]: "100%" },
		blockSize: { default: "100%", [phone]: "auto" },
		flexShrink: 0,
		// room above the places so an unread dot or count stays clear of the top line
		paddingBlockStart: { default: space.md, [phone]: space.sm },
		paddingBlockEnd: { default: space.md, [phone]: `max(${space.xxs}, ${safeArea.bottom})` },
		paddingInline: { default: 0, [phone]: space.xs },
		// on the app's chrome, like the sidebar beside it, with no line between them
		backgroundColor: { default: "transparent", [phone]: color.panel },
		borderInlineEndWidth: 0,
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
		borderBlockStartWidth: { default: 0, [phone]: 1 },
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	group: {
		display: "flex",
		flexDirection: { default: "column", [phone]: "row" },
		alignItems: "center",
		justifyContent: { default: "flex-start", [phone]: "space-around" },
		flexGrow: { default: 0, [phone]: 1 },
		gap: { default: space.xs, [phone]: 0 },
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	workspaces: { display: { default: "flex", [phone]: "none" } },
	item: { display: { default: "block", [phone]: "flex" }, flexGrow: { default: 0, [phone]: 1 }, justifyContent: "center", minWidth: 0 },
	divider: { display: { default: "block", [phone]: "none" }, inlineSize: 28, blockSize: 1, flexShrink: 0, backgroundColor: color.line },
	footer: {
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		justifyContent: "center",
		gap: space.sm,
		marginBlockStart: { default: "auto", [phone]: 0 },
		minInlineSize: { default: 0, [phone]: 44 },
		minBlockSize: { default: 0, [phone]: 48 },
	},
	place: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xxs,
		// a phone shares the bar's width among the places, down to 320px with six of them
		inlineSize: { default: 52, [phone]: "100%" },
		minInlineSize: { default: 0, [phone]: 44 },
		minBlockSize: { default: 0, [phone]: 48 },
		paddingBlock: { default: space.xs, [phone]: 0 },
		borderRadius: corner.control,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontSize: font.xxs,
		fontWeight: weight.medium,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	placeIcon: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		inlineSize: density.row,
		blockSize: density.row,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		// the highlight shows at once and fades out
		transitionProperty: "background-color",
		transitionDuration: { default: motion.hover, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": "0s" } },
	},
	placeCurrent: { color: color.fg },
	placeIconCurrent: { backgroundColor: { default: color.selected, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	workspace: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		inlineSize: density.row,
		blockSize: density.row,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}`,
		fontSize: font.sm,
		fontWeight: weight.bold,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, box-shadow",
		transitionDuration: motion.fast,
	},
	workspaceCurrent: { backgroundColor: color.accent, color: color.accentFg, boxShadow: `0 0 0 2px ${color.app}, 0 0 0 4px ${color.fg}` },
	badge: {
		position: "absolute",
		insetBlockStart: -4,
		insetInlineEnd: -6,
		boxSizing: "border-box",
		minInlineSize: 18,
		blockSize: 18,
		paddingInline: 5,
		borderRadius: corner.pill,
		backgroundColor: color.danger,
		color: color.panel,
		boxShadow: `0 0 0 2px ${color.app}`,
		fontSize: font.xxs,
		fontWeight: weight.bold,
		// eslint-disable-next-line no-restricted-syntax -- the line is the badge's height, so the text sits centered
		lineHeight: "18px",
		textAlign: "center",
		fontVariantNumeric: "tabular-nums",
	},
	dot: {
		position: "absolute",
		insetBlockStart: 0,
		insetInlineEnd: 0,
		inlineSize: 8,
		blockSize: 8,
		borderRadius: corner.pill,
		backgroundColor: color.fg,
		boxShadow: `0 0 0 2px ${color.app}`,
	},
	// the phone's tab bar: the same places in a row, over the safe area
	bar: {
		boxSizing: "border-box",
		display: "grid",
		gridAutoFlow: "column",
		gridAutoColumns: "1fr",
		flexShrink: 0,
		paddingBlockStart: space.xs,
		paddingBlockEnd: `max(${space.xs}, ${safeArea.bottom})`,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
	},
	tab: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xxs,
		minBlockSize: 48,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.medium,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		WebkitTapHighlightColor: "transparent",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
	},
	tabCurrent: { color: color.fg, fontWeight: weight.semibold },
	tabIcon: { position: "relative", display: "grid", placeItems: "center" },
})

const Marker = <M>(h: Html.H<M>, place: { readonly count?: number | undefined; readonly unread?: boolean | undefined }) =>
	(place.count ?? 0) > 0
		? h.span.attrs({ "aria-hidden": "true", "data-mark": countText(place.count!), ...sx(styles.badge, styles.drawn) })
		: place.unread === true && h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) })

export interface WorkspaceRailOptions<M> {
	/** the rail's accessible name */
	readonly label: string
	readonly workspaces?: ReadonlyArray<RailWorkspace> | undefined
	/** the workspace you're in */
	readonly workspace?: string | undefined
	readonly places: ReadonlyArray<RailPlace>
	/** the place you're in */
	readonly current?: string | undefined
	/** under the places: the reader's avatar, a create button */
	readonly footer?: View.Input<M> | undefined
}

/** The far-edge rail: workspaces, then the app's places, each with its count or dot. */
export const WorkspaceRail = <M>(h: Html.H<M>, options: WorkspaceRailOptions<M>) =>
	h.nav.attrs({ "aria-label": options.label, ...sx(styles.rail) }).children(
		(options.workspaces ?? []).length > 0 && [
			h.ul.key("workspaces").attrs({ "aria-label": t(h, "workspaceRail.workspaces"), ...sx(styles.group, styles.workspaces) }).children(
				...(options.workspaces ?? []).map((w) => h.li.key(w.id).children(
					h.a.attrs({
						href: w.href,
						"aria-label": spoken(w.name, w),
						"aria-current": w.id === options.workspace ? "true" : undefined,
						title: w.name,
						...sx(styles.workspace, w.id === options.workspace && styles.workspaceCurrent),
					}).children(h.span.attrs({ "aria-hidden": "true", "data-mark": w.mark.slice(0, 2), ...sx(styles.drawn) }), w.id === options.workspace ? null : Marker(h, w)),
				)),
			),
			h.span.key("divider").attrs({ "aria-hidden": "true", ...sx(styles.divider) }),
		],
		h.ul.key("places").attrs(sx(styles.group)).children(
			...options.places.map((p) => h.li.key(p.id).attrs(sx(styles.item)).children(
				h.a.attrs({
					href: p.href,
					"aria-label": spoken(p.label, p),
					"aria-current": p.id === options.current ? "page" : undefined,
					...sx(styles.place, p.id === options.current && styles.placeCurrent, stylex.defaultMarker()),
				}).children(
					h.span.attrs(sx(styles.placeIcon, p.id === options.current && styles.placeIconCurrent)).children(RailIconView(h, p.icon), Marker(h, p)),
					h.span.attrs({ "aria-hidden": "true" }).children(p.label),
				),
			)),
		),
		options.footer !== undefined && h.div.key("footer").attrs(sx(styles.footer)).children(options.footer),
	)

/** The phone's tab bar: the same places along the bottom, over the home indicator. */
export const TabBar = <M>(h: Html.H<M>, options: { readonly label: string; readonly places: ReadonlyArray<RailPlace>; readonly current?: string | undefined }) =>
	h.nav.attrs({ "aria-label": options.label, ...sx(styles.bar) }).children(
		...options.places.map((p) => h.a.key(p.id).attrs({
			href: p.href,
			"aria-label": spoken(p.label, p),
			"aria-current": p.id === options.current ? "page" : undefined,
			...sx(styles.tab, p.id === options.current && styles.tabCurrent),
		}).children(
			h.span.attrs(sx(styles.tabIcon)).children(RailIconView(h, p.icon, 22), Marker(h, p)),
			h.span.attrs({ "aria-hidden": "true" }).children(p.label),
		)),
	)
