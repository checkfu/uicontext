import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import type * as Native from "@effect/ui-native/Native"
import { type LayoutValue, navigationBeside, WithLayout } from "./Layout.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf } from "./Theme.ts"

// AppShell on a phone or a tablet: the regions of an app's screen. A bar on top, the page (usually
// the kit's Stack of screens), a tab bar along the bottom, the navigation in a drawer from the start
// edge, and a side panel as a sheet from the bottom. Every region but the page is optional, and the
// shell keeps them inside the safe area. AppFrame fills it with the app's links.
//
// It reads the layout itself, under a LayoutProvider (Layout.ts), and keeps one tree as it changes:
// from a medium window up the navigation stays beside the page in place of the drawer and the tab
// bar, and a `detail` pane, such as the record a list opened, shows beside the page. Spanned across
// a hinge, the page and its detail take a screen each; a page with no detail takes the second screen,
// with the navigation on the first, so nothing sits across the hinge.
//
//   AppShell(h, { label: "Northstar navigation", header: bar, main: Stack(h, { ... }), tabs: TabBar(h, { ... }),
//     navigation: { open: model.drawer, onOpenChange: (open) => Msg.ChangedDrawer({ open }), title: "Northstar", content: links } })

/** Each type after `M` is what a region needs, such as the Router for the Stack's screens or a tab bar's links. */
export interface AppShellOptions<M, Main = never, Head = never, Tabs = never, Status = never, Nav = never, Panel = never> {
	/** the page: a screen, or the kit's Stack of them */
	readonly main: Native.NoTextInput<M, Main>
	/** a second pane beside the page, such as the record a list opened; for a window that splits */
	readonly detail?: Native.NoTextInput<M, Main>
	/** the detail pane's accessible name */
	readonly detailLabel?: string | undefined
	/** the bar over the detail pane: its title */
	readonly detailHeader?: Native.NoTextInput<M, Head>
	/** the page's accessible name: the screen it shows */
	readonly mainLabel?: string | undefined
	/** the bar over the page: the screen's title, the way back, the navigation button */
	readonly header?: Native.NoTextInput<M, Head>
	/** the tab bar along the bottom */
	readonly tabs?: Native.NoTextInput<M, Tabs>
	/** a strip under the page, over the tab bar: a call you're in, a sync state */
	readonly status?: Native.NoTextInput<M, Status>
	/** drawn over the page's foot, above the status and the tab bar: the Toaster's toasts */
	readonly overlay?: Native.NoTextInput<M, Status>
	/** the app's navigation, in a drawer from the start edge; the caller keeps whether it's open */
	readonly navigation?: {
		readonly open: boolean
		readonly onOpenChange: (open: boolean) => M | undefined
		/** the drawer's heading: the app's name */
		readonly title: string
		readonly content: Native.NoTextInput<M, Nav>
		/** the account, or other controls, at the drawer's foot */
		readonly footer?: Native.NoTextInput<M>
	} | undefined
	/** a side panel (an assistant, a record's details) as a sheet from the bottom */
	readonly panel?: {
		readonly open: boolean
		readonly label: string
		readonly content: Native.NoTextInput<M, Panel>
		/** what Back, the close button or a press outside sends */
		readonly closed: M
	} | undefined
	/** the screens end in a bar of their own, such as a canvas's tools: the strip under it takes the bar's color */
	readonly bottomBar?: boolean | undefined
	/** `grouped` while the page is inset groups on a gray ground: the top inset takes that ground */
	readonly ground?: "grouped" | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	// the safe area's padding shows the bar's color above the bar, and below the page the tab bar's
	// color, or the page's own when there's no tab bar
	root: { flex: 1, backgroundColor: t.color.panel },
	bare: { backgroundColor: t.color.app },
	// behind the top inset: the bar's color, whatever the root's
	backdrop: { position: "absolute", top: 0, start: 0, end: 0, height: "50%", backgroundColor: t.color.panel },
	groundGrouped: { backgroundColor: t.color.grouped },
	// Android's navigation bar is tinted, and its tint runs under the gesture bar
	navTint: { backgroundColor: t.scheme === "dark" ? t.color.raised : t.color.grouped },
	row: { flex: 1, minHeight: 0, flexDirection: "row" },
	column: { flex: 1, minWidth: 0, minHeight: 0 },
	main: { flex: 1, minHeight: 0, backgroundColor: t.color.app },
	// a list beside its record: wide enough for a row's title and meta, the rest for the record
	list: { flexGrow: 0, flexShrink: 0, flexBasis: 360, minHeight: 0, borderEndWidth: t.stroke.hairline, borderColor: t.color.line },
	detail: { flex: 1, minWidth: 0, minHeight: 0 },
	sidebar: { width: t.density.sidebar, minHeight: 0, backgroundColor: t.color.sidebar, borderEndWidth: t.stroke.hairline, borderColor: t.color.line },
	sidebarTitle: { ...t.type.cardTitle, color: t.color.fg, minHeight: t.density.header, paddingHorizontal: t.space.lg, textAlignVertical: "center", lineHeight: t.density.header },
	sidebarBody: { paddingHorizontal: t.space.sm, paddingBottom: t.space.lg, gap: t.space.lg },
	sidebarFooter: { flexDirection: "row", paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

export const AppShell = <M, Main = never, Head = never, Tabs = never, Status = never, Nav = never, Panel = never>(
	h: Native.H<M>,
	options: AppShellOptions<M, Main, Head, Tabs, Status, Nav, Panel>,
) => WithLayout<M, Main | Head | Tabs | Status | Nav | Panel>(h, { key: "shell", view: (layout) => shellAt(h, options, layout) })

// the sheet's handle, heading and safe area above and below a panel
const PANEL_CHROME = 120

/** The shell at a layout already read: for AppFrame, which reads it to choose its own parts. */
export const shellAt = <M, Main = never, Head = never, Tabs = never, Status = never, Nav = never, Panel = never>(
	h: Native.H<M>,
	options: AppShellOptions<M, Main, Head, Tabs, Status, Nav, Panel>,
	layout: LayoutValue,
) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const navigation = options.navigation
	const panel = options.panel
	const detail = options.detail
	const hinge = layout.hinge
	// across a hinge with no detail, the navigation fills the first screen and the page the second
	const spread = hinge !== null && detail === undefined
	// the navigation as a column beside the page, or undefined for a drawer
	const beside = navigation !== undefined && navigationBeside(layout, detail !== undefined) ? navigation : undefined
	// the open drawer is a modal over the page: the overlay, the app's toasts, moves onto it
	const drawerOpen = navigation !== undefined && beside === undefined && navigation.open
	const page = h.view.key("page").style(s.main).prop("role", "main").prop("accessibilityLabel", options.mainLabel).children(options.main, !drawerOpen && options.overlay)
	const tabs = beside === undefined && options.tabs
	// the bottom inset shows the panel color under a tab bar or the screen's own bar
	const barBelow = tabs || options.bottomBar === true
	const tinted = tabs !== false && tabs !== undefined && theme.os === "android"
	// One tree at every size, so turning the device keeps each screen and what's in it: the sidebar,
	// then the page under its bar with the status and tabs, then the detail under its own bar. One
	// pane fills the width; split, the page is a list's width, or across a hinge one screen's.
	const first = detail === undefined ? s.column : hinge === null ? s.list : { ...s.column, flex: 0, width: hinge.start, marginEnd: hinge.width }
	return SafeArea(h)
		.style({ ...s.root, ...(barBelow ? {} : options.ground === "grouped" ? s.groundGrouped : s.bare), ...(tinted ? s.navTint : {}) })
		.prop("testID", options.testID)
		.children(
			(!barBelow || tinted || options.ground === "grouped") && h.view.key("backdrop").style({ ...s.backdrop, ...(options.ground === "grouped" ? s.groundGrouped : {}) }).prop("pointerEvents", "none").prop("importantForAccessibility", "no-hide-descendants"),
			h.view.key("frame").style(s.row).children(
				beside !== undefined &&
					h.view.key("sidebar").style(spread && hinge !== null ? { ...s.sidebar, width: hinge.start, marginEnd: hinge.width } : s.sidebar).prop("role", "navigation").children(
						h.text.style(s.sidebarTitle).prop("role", "heading").prop("numberOfLines", 1).children(beside.title),
						h.scroll.style(s.column).contentContainerStyle(s.sidebarBody).children(beside.content),
						beside.footer !== undefined && h.view.style(s.sidebarFooter).children(beside.footer),
					),
				h.view.key("first").style(first).children(options.header, page, options.status, tabs),
				detail !== undefined &&
					h.view
						.key("detail")
						.style(s.detail)
						.prop("accessibilityLabel", options.detailLabel)
						.children(options.detailHeader, h.view.style(s.main).children(detail)),
			),
			navigation !== undefined &&
				beside === undefined &&
				Sheet<M, Nav | Status>(h, {
					key: "navigation",
					...(drawerOpen && options.overlay !== undefined ? { overlay: options.overlay } : {}),
					open: navigation.open,
					side: "start",
					title: navigation.title,
					onOpenChange: navigation.onOpenChange,
					children: navigation.content,
					...(navigation.footer === undefined ? {} : { footer: navigation.footer }),
				}),
			panel !== undefined &&
				Sheet(h, {
					key: "panel",
					open: panel.open,
					// beside a page wide enough, the panel comes in from the end edge as the browser's does
					...(layout.size === "compact" ? {} : { side: "end" as const, size: "sm" as const }),
					title: panel.label,
					onOpenChange: (open) => (open ? undefined : panel.closed),
					// a panel scrolls itself and keeps its own footer, as an assistant's composer: it gets a
					// fixed height under the sheet's heading, most of the window from the bottom
					children: h.view.style({ height: Math.round(layout.height * (layout.size === "compact" ? 0.85 : 1)) - PANEL_CHROME }).children(panel.content),
				}),
		)
}
