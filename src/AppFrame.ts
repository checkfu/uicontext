import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { AppShell, type ShellShortcut, SidebarButton } from "./AppShell.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { formatNumber } from "./domain/Format.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { appFrameLabels } from "./locale/en/appFrame.ts"

const { t } = labels(appFrameLabels)

// AppFrame: the frame every app shares. The app shell (rail, a resizable sidebar that turns into a drawer
// on narrow frames, tabs, the page, a side panel and a status bar; every region but the page is
// optional), the sidebar's brand, route links and account, and the header row each page draws above
// its content. Pages own their header, so a page decides its own breadcrumb and actions.
//
//   AppFrame(h, {
//     app: { name: "Northstar", mark: "N" },
//     agentId: "issue-tracker-shell",
//     sections: [{ label: "Views", items: [{ id: "all", label: "All issues", href, icon: "issues", count: 13 }] }],
//     current: "all",
//     main: IssuesPage(h, { ... }),
//   })
//
// A full frame adds `rail` (a WorkspaceRail, which carries the account instead of the sidebar),
// `tabs` (a TabStrip), `status` (a StatusBar), and `panel` with `toggled` for ⌘.
//
// A section with `end: true` sits at the foot of the sidebar, above the account. `sidebar: false`
// leaves the sidebar out for a page that draws its own navigation, such as an app mounted inside
// another app's frame: no brand, links, account or sidebar button. The page is a region, not a main
// landmark, ⌘B passes to it, and ⌘., ⌘/ and F6 answer only while focus is inside the frame.

const narrow = "@container (max-width: 640px)"

/** Style atoms the templates' pages share: toolbars, segmented toggles, pills, dialogs. */
export const frame = stylex.create({
	// the app's box: sheets and dialogs cover it, not the whole screen, when the app sits inside a page.
	// The name is scoped to the frame, so overlays outside it (a page's search) and in other frames on
	// the same page never find it.
	root: { height: "100%", minHeight: 0, color: color.fg, backgroundColor: color.app, isolation: "isolate", anchorName: "--app-frame", anchorScope: "--app-frame" },
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0 },
	// a root whose page fills it, so a page-sized message can sit in the middle
	column: { display: "flex", flexDirection: "column" },
	middle: { justifyContent: "center" },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	bar: {
		display: "flex", flexWrap: "nowrap", justifyContent: "space-between", alignItems: "center", gap: space.md, flexShrink: 0,
		minHeight: density.header, paddingBlock: space.sm, paddingInline: { default: space.xl, [narrow]: space.lg },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	// the trail keeps room for the current page's name; the actions give way first
	trail: { display: "flex", alignItems: "center", gap: space.sm, minWidth: "min(7rem, 40%)", color: color.muted, fontSize: font.sm, whiteSpace: "nowrap", overflow: "hidden" },
	trailLink: { color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)`,
		// a finger gets the bar's height to tap
		display: { default: null, "@media (pointer: coarse)": "inline-block" }, lineHeight: { default: null, "@media (pointer: coarse)": density.control } },
	// one crumb and its separator, on one line; only the current page's label shrinks
	crumb: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, flexShrink: 0, whiteSpace: "nowrap" },
	crumbLast: { flexShrink: 1 },
	// the sidebar's button and the trail, at the start of a page's header row on a phone
	lead: { display: "flex", alignItems: "center", gap: space.sm, minWidth: "min(9rem, 50%)", flexShrink: 1 },
	trailHide: { display: { default: "flex", [narrow]: "none" } },
	trailCurrent: { color: color.fg, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis" },
	trailSep: { color: color.faint },
	actions: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.sm, flexShrink: 1, minWidth: 0 },
	heading: { display: "flex", flexWrap: "wrap", alignItems: "end", justifyContent: "space-between", gap: space.md,
		paddingTop: space.xl, paddingBottom: space.md, paddingInline: { default: space.xl, [narrow]: space.lg } },
	title: { fontSize: font.xl, lineHeight: 1.2, fontWeight: 600, letterSpacing: "-0.01em", margin: 0 },
	hint: { color: color.muted, fontSize: font.sm, margin: 0, lineHeight: 1.55 },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minWidth: 0 },
	tools: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: space.md,
		paddingBlock: space.sm, paddingInline: { default: space.xl, [narrow]: space.lg },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	pill: { display: "inline-flex", alignItems: "center", gap: space.xs, height: 20, borderRadius: corner.pill, paddingInline: space.md,
		fontSize: font.xs, fontWeight: 500, whiteSpace: "nowrap", color: color.muted, backgroundColor: color.selected },
	// a segmented toggle: the chosen option is a lifted chip on a quiet track
	segmented: { display: "inline-flex", alignItems: "center", gap: space.xxs, padding: 3, borderRadius: corner.control, backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}` },
	segment: { display: "inline-flex", alignItems: "center", gap: space.sm, height: `calc(${density.control} - 6px)`, paddingInline: space.md, borderWidth: 0, borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: "transparent", color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, cursor: "pointer",
		transitionProperty: "background-color, color, box-shadow", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 1 },
	segmentOn: { backgroundColor: color.panel, color: color.fg, boxShadow: `${elevation.control}, 0 0 0 ${stroke.hairline} ${color.line}` },
	// toolbar controls sit at the 32px control height, next to the segmented toggles
	control: { minBlockSize: density.control, blockSize: density.control, paddingBlock: 0, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
	search: { width: "min(100%, 13rem)", minWidth: 0 },
	select: { width: "9.5rem", maxWidth: "100%" },
	modal: { display: "grid", gap: space.xl },
	hideNarrow: { display: { default: "inline-flex", [narrow]: "none" } },
})

const side = stylex.create({
	brand: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: 32, paddingInline: space.xs,
		fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em", color: color.fg, textDecoration: "none", borderRadius: corner.control,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	brandName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, width: 24, height: 24, borderRadius: corner.tag,
		color: color.accentFg, backgroundColor: color.accent, fontSize: font.xs, fontWeight: 600, boxShadow: elevation.card },
	body: { display: "flex", flexDirection: "column", gap: space.lg, flexGrow: 1, minHeight: 0, paddingInline: space.md, paddingBlock: space.md },
	top: { display: "flex", flexDirection: "column", gap: space.xxs },
	section: { display: "flex", flexDirection: "column", gap: space.xxs },
	// the links fill the sidebar's height, so a group pinned to its end sits above the account
	fill: { flexGrow: 1 },
	end: { marginTop: "auto" },
	label: { color: color.faint, fontSize: font.xs, fontWeight: 500, paddingInline: space.md, paddingBlock: space.xs },
	link: {
		display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: density.control, paddingInline: space.md, borderRadius: corner.control,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		fontSize: font.sm, fontWeight: 500, textDecoration: "none",
		transitionProperty: "background-color, color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
	},
	current: { color: color.fg, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	linkLabel: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	count: { marginInlineStart: "auto", fontSize: font.xs, fontVariantNumeric: "tabular-nums", color: color.faint },
	dot: { width: 8, height: 8, borderRadius: corner.pill, flexShrink: 0 },
	footer: { display: "flex", alignItems: "center", gap: space.md, marginTop: "auto", paddingInline: space.md, paddingBlock: space.sm,
		color: color.muted, fontSize: font.sm },
	avatar: { display: "grid", placeItems: "center", flexShrink: 0, width: 24, height: 24, borderRadius: corner.pill,
		backgroundColor: color.selected, color: color.fg, fontSize: font.xs, fontWeight: 600 },
	who: { display: "grid", minWidth: 0, lineHeight: 1.3 },
	whoName: { color: color.fg, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	whoMeta: { color: color.faint, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
})

const icons = {
	issues: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
	board: "M4 5h5v14H4zm5 0h11v14H9m6-14v14",
	person: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
	people: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2m15-18.87a4 4 0 0 1 0 7.75M23 21v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
	check: "m5 12 4 4L19 6",
	plus: "M12 5v14M5 12h14",
	pulse: "M3 12h4l3-7 4 14 3-7h4",
	flow: "M9 3h6v6H9zm-6 12h6v6H3zm12 0h6v6h-6zM12 9v3M6 15v-3h12v3",
	grid: "M3 4h18v16H3zm0 5h18m-18 5h18M10 4v16",
	building: "M5 21V5l14-2v18M3 21h18M9 8h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1",
	clock: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",
	branch: "M6 8v8m0-8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM18 8v1a6 6 0 0 1-6 6H6m12-7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
	chat: "M4 5h16v11H9l-5 4V5Zm4 4h8m-8 3h5",
	sun: "M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2m-17.1 7.1 1.4-1.4M17.7 6.3l1.4-1.4M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z",
	settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",
	doc: "M14 3H6v18h12V7l-4-4Zm0 0v4h4M9 13h6m-6 4h4",
	inbox: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6l2-8Z",
	terminal: "m5 8 4 4-4 4m6 0h8M3 4h18v16H3z",
	bot: "M12 3v3m-6 3h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm3 5h.01M15 14h.01M9 17h6",
	spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm7 11 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z",
	brain: "M9 3a3 3 0 0 0-3 3v.2A3 3 0 0 0 4 9a3 3 0 0 0 1 2.2A3 3 0 0 0 4 14a3 3 0 0 0 2 2.8V17a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm6 0a3 3 0 0 1 3 3v.2A3 3 0 0 1 20 9a3 3 0 0 1-1 2.2 3 3 0 0 1 1 2.8 3 3 0 0 1-2 2.8V17a3 3 0 0 1-6 0",
	monitor: "M3 4h18v12H3zm5 16h8m-4-4v4",
	calendar: "M4 6h16v14H4zm0 4h16M8 3v4m8-4v4",
	search: "m21 21-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
	star: "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z",
	folder: "M3 6h6l2 2h10v11H3z",
	trash: "M4 7h16M9.5 7V4.5h5V7M6.5 7l.9 13h9.2l.9-13M10 11v5m4-5v5",
	plug: "M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0V8Zm6 9v4",
	bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4a2 2 0 0 0 4 0",
	back: "M15 18l-6-6 6-6",
	forward: "M9 18l6-6-6-6",
	panel: "M3 4h18v16H3zM15 4v16",
	flag: "M5 21V4m0 0h11l-2 4 2 4H5",
	more: "M5 12h.01M12 12h.01M19 12h.01",
	chevronDown: "m6 9 6 6 6-6",
	mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0M12 19v3",
	pause: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM10 9v6m4-6v6",
	close: "M6 6l12 12M18 6 6 18",
	globe: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z",
	files: "M14 3H6v18h12V7l-4-4Zm0 0v4h4",
	mail: "M3 5h18v14H3zm0 0 9 7 9-7",
	phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z",
	note: "M5 3h10l4 4v14H5zm4 7h6m-6 4h6m-6 4h3",
	stage: "M4 12h13m-5-6 6 6-6 6",
	chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
	upload: "M12 16V4m0 0-5 5m5-5 5 5M4 16v4h16v-4",
	target: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-4 0a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-4 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
	download: "M12 4v12m0 0-5-5m5 5 5-5M4 20h16",
	key: "M15 7a4 4 0 1 1-3.9 4.9L3 20v-3l2-2v-2h2l2.1-2.1A4 4 0 0 1 15 7Zm1 0h.01",
	filter: "M4 5h16l-6 7v6l-4 2v-8L4 5Z",
	funnel: "M3 4h18l-7 9v6l-4 2v-8L3 4Z",
	grid4: "M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z",
	activity: "M3 12h4l3-7 4 14 3-7h4",
	send: "M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z",
	archive: "M3 4h18v4H3zm2 4v12h14V8M10 12h4",
	alert: "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
	pencil: "M4 20h4L19 9l-4-4L4 16v4Zm11-15 4 4",
	tag: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8ZM7.5 7.5h.01",
} as const
export type FrameIconName = keyof typeof icons

/** A stroked 24px icon, drawn at `size`, hidden from assistive tech. */
export const FrameIcon = <M>(h: Html.H<M>, name: FrameIconName, size = 15) => h.svg.attrs({
	width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.65",
	"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
}).children(h.path.attr("d", icons[name]))

export interface FrameLink {
	readonly id: string
	readonly label: string
	/** a printed route */
	readonly href: string
	readonly icon?: FrameIconName | undefined
	/** a colored dot in place of the icon (a channel, a project) */
	readonly dot?: string | undefined
	readonly count?: number | undefined
}

export interface FrameSection {
	/** shown above the links; leave it out for the top group */
	readonly label?: string | undefined
	readonly items: ReadonlyArray<FrameLink>
	/** true: the group sits at the foot of the sidebar, above the account */
	readonly end?: boolean | undefined
}

export interface AppFrameOptions<M, Main, Panel, Top, Rail = never, Tabs = never, Status = never, Head = never, Side = never> {
	readonly app: { readonly name: string; readonly mark: string; readonly href: string }
	/** the shell's agent id, unique on the page */
	readonly agentId: string
	readonly sections: ReadonlyArray<FrameSection>
	/** the id of the link for the current route */
	readonly current: string | undefined
	/** who's signed in, at the foot of the sidebar; leave it out when the rail shows them */
	readonly account?: { readonly name: string; readonly meta: string } | undefined
	/** a control above the links: a "New issue" button, a search */
	readonly sidebarTop?: Top
	/** in place of the brand at the top of the sidebar: a workspace switcher */
	readonly sidebarHeader?: Head
	/**
	 * in place of the route links: a list of records. false: no sidebar at all (no brand, links,
	 * account or button for it), for a page that draws its own navigation, such as a mounted app; the
	 * rail, tabs, panel and status bar stay
	 */
	readonly sidebar?: Side | false
	/** @deprecated Use `sidebar: false`. */
	readonly withoutSidebar?: boolean | undefined
	readonly main: Main
	/** the main region's accessible name: the page or tab it shows */
	readonly mainLabel?: string | undefined
	/** an end panel: an assistant, a detail rail; `toggled` answers ⌘. */
	readonly panel?: { readonly open: boolean; readonly label: string; readonly content: Panel; readonly closed: M; readonly toggled?: M | undefined
		/** false: the panel draws its own header and close button */
		readonly header?: boolean | undefined
	} | undefined
	/** the far-start rail: a WorkspaceRail */
	readonly rail?: Rail
	/** document tabs over the page: a TabStrip */
	readonly tabs?: Tabs
	/** the bottom strip: a StatusBar */
	readonly status?: Status
	/** keeps the frame's widths and the sidebar's state in this browser, under this key */
	readonly storageKey?: string | undefined
	/** the app's own shortcuts, listed under the frame's on ⌘/ */
	readonly shortcuts?: ReadonlyArray<ShellShortcut> | undefined
	/**
	 * the sidebar's id, when every page draws its button in its own header (PageBar's `sidebarId`): a
	 * phone then gets no row of its own for the button
	 */
	readonly sidebarId?: string | undefined
}

const initials = (name: string) => name.split(/\s+/u).map((part) => part[0] ?? "").join("").slice(0, 2).toUpperCase()

/** The app frame: the shell with the app's sidebar, and the page in its main area. */
export const AppFrame = <
	M,
	const Main extends View.Input<M, unknown>,
	const Panel extends View.Input<M, unknown> = never,
	const Top extends View.Input<M, unknown> = never,
	const Rail extends View.Input<M, unknown> = never,
	const Tabs extends View.Input<M, unknown> = never,
	const Status extends View.Input<M, unknown> = never,
	const Head extends View.Input<M, unknown> = never,
	const Side extends View.Input<M, unknown> = never,
>(h: Html.H<M>, options: AppFrameOptions<M, Main, Panel, Top, Rail, Tabs, Status, Head, Side>) => {
	const { app, sections, current, account, panel } = options
	const bare = options.sidebar === false || options.withoutSidebar === true
	const link = (item: FrameLink) => h.a.key(item.id).attrs({
		href: item.href,
		"aria-current": item.id === current ? "page" : undefined,
		...sx(side.link, item.id === current && side.current),
	}).children(
		item.dot !== undefined
			? h.span.attrs({ "aria-hidden": "true", class: sx(side.dot).class, style: `background-color:${item.dot}` })
			: item.icon !== undefined && FrameIcon(h, item.icon),
		h.span.attrs(sx(side.linkLabel)).children(item.label),
		item.count !== undefined && h.span.attrs({ "aria-label": `${countLabel(h, item.count, "item")}`, ...sx(side.count) }).children(formatNumber(item.count)),
	)
	return AppShell(h, {
		props: {
			label: t(h, "appFrame.nameNavigation", { name: app.name }), agentId: options.agentId, panelOpen: panel?.open === true, panelLabel: panel?.label ?? "Panel",
			...(options.mainLabel === undefined ? {} : { mainLabel: options.mainLabel }),
			...(options.storageKey === undefined ? {} : { storageKey: options.storageKey }),
			...(options.shortcuts === undefined ? {} : { shortcuts: options.shortcuts }),
			...(panel?.header === false ? { panelHeader: false } : {}),
			...(options.sidebarId === undefined ? {} : { sidebarId: options.sidebarId, headerToggle: true }),
		},
		onEmit: (event) => (event._tag === "RequestedClosePanel" ? panel?.closed : event._tag === "RequestedTogglePanel" ? panel?.toggled : undefined),
		slots: {
			rail: options.rail,
			sidebarHeader: bare ? undefined : options.sidebarHeader !== undefined ? options.sidebarHeader : h.a.attrs({ href: app.href, ...sx(side.brand) }).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(side.mark) }).children(app.mark),
				h.span.attrs(sx(side.brandName)).children(app.name),
			),
			sidebar: bare ? undefined : h.div.attrs(sx(side.body)).children(
				options.sidebarTop !== undefined && h.div.attrs(sx(side.top)).children(options.sidebarTop),
				options.sidebar !== undefined && options.sidebar !== false
					? options.sidebar
					: h.nav.attrs({ "aria-label": app.name, ...sx(side.top, sections.some((section) => section.end === true) && side.fill) }).children(
						sections.map((section, index) => h.div.key(section.label ?? `section-${index}`).attrs(sx(side.section, section.end === true && side.end)).children(
							section.label !== undefined && h.span.attrs(sx(side.label)).children(section.label),
							section.items.map(link),
						)),
					),
				account !== undefined && h.div.attrs(sx(side.footer)).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(side.avatar) }).children(initials(account.name)),
					h.span.attrs(sx(side.who)).children(
						h.span.attrs(sx(side.whoName)).children(account.name),
						h.span.attrs(sx(side.whoMeta)).children(account.meta),
					),
				),
			),
			tabs: options.tabs,
			main: options.main,
			panel: panel?.open === true ? panel.content : undefined,
			status: options.status,
		},
	})
}

export interface Crumb {
	readonly label: string
	/** a printed route; the last crumb is the current page and has none */
	readonly href?: string | undefined
}

/** A page's header row: where you are on the start side, the page's actions on the end side. */
export const PageBar = <M, const A extends View.Input<M, unknown> = never>(
	h: Html.H<M>,
	options: {
		readonly trail: ReadonlyArray<Crumb>
		readonly actions?: A
		/** the frame's sidebar, when it is a drawer on a phone: its button leads this row instead of a row of its own */
		readonly sidebarId?: string | undefined
	},
) => {
	const trail = h.nav.attrs({ "aria-label": t(h, "appFrame.breadcrumb"), ...sx(frame.trail) }).children(
			options.trail.map((crumb, index) => {
				const last = index === options.trail.length - 1
				// on narrow frames the early crumbs hide, and so does a section name that links nowhere, so
				// the current page's name has the room; each separator hides with what it follows. Beside
				// the sidebar's button every crumb but the page's own hides: the drawer has the way back
				const keep = options.sidebarId === undefined ? 2 : 1
				const hides = (at: number) => at < options.trail.length - keep || (at < options.trail.length - 1 && options.trail[at]!.href === undefined)
				const early = hides(index)
				const leads = index > 0 && !early && hides(index - 1)
				return h.span.key(`${index}`).attrs(sx(frame.crumb, last && frame.crumbLast, early && frame.trailHide)).children(
					index > 0 && h.span.attrs({ "aria-hidden": "true", ...sx(frame.trailSep, leads && frame.trailHide) }).children("/"),
					last || crumb.href === undefined
						? h.span.attrs({ "aria-current": last ? "page" : undefined, ...sx(last ? frame.trailCurrent : null) }).children(crumb.label)
						: h.a.attrs({ href: crumb.href, ...sx(frame.trailLink) }).children(crumb.label),
				)
			}),
		)
	return h.header.attrs(sx(frame.bar)).children(
		options.sidebarId === undefined
			? trail
			: h.div.attrs(sx(frame.lead)).children(SidebarButton(h, { sidebarId: options.sidebarId, label: t(h, "appFrame.showNavigation") }), trail),
		options.actions !== undefined && h.div.attrs(sx(frame.actions)).children(options.actions),
	)
}
