import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import type * as Native from "@effect/ui-native/Native"
import { layoutOf, sidebarShows } from "./Layout.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf } from "./Theme.ts"

// AppShell on a phone or a tablet: the regions of an app's screen. A bar on top, the page (usually
// the kit's Stack of screens), a tab bar along the bottom, the navigation in a drawer from the start
// edge, and a side panel as a sheet from the bottom. Every region but the page is optional, and the
// shell keeps them inside the safe area. AppFrame fills it with the app's links.
//
// It follows the layout its component reads (`reads: { layout: layoutSource }`, from Layout.ts):
// from a medium window up the navigation stays beside the page in place of the drawer and the tab
// bar, and a `detail` pane, such as the record a list opened, shows beside the page. Spanned across
// a hinge, the page and its detail take a screen each.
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
	/** the page's accessible name: the screen it shows */
	readonly mainLabel?: string | undefined
	/** the bar over the page: the screen's title, the way back, the navigation button */
	readonly header?: Native.NoTextInput<M, Head>
	/** the tab bar along the bottom */
	readonly tabs?: Native.NoTextInput<M, Tabs>
	/** a strip under the page, over the tab bar: a call you're in, a sync state */
	readonly status?: Native.NoTextInput<M, Status>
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
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	// the safe area's padding shows the bars' color above the bar and below the tab bar
	root: { flex: 1, backgroundColor: t.color.panel },
	row: { flex: 1, minHeight: 0, flexDirection: "row" },
	column: { flex: 1, minWidth: 0, minHeight: 0 },
	main: { flex: 1, minHeight: 0, backgroundColor: t.color.app },
	// a list beside its record: wide enough for a row's title and meta, the rest for the record
	list: { flexGrow: 0, flexShrink: 0, flexBasis: 360, minHeight: 0, backgroundColor: t.color.app, borderEndWidth: t.stroke.hairline, borderColor: t.color.line },
	detail: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: t.color.app },
	sidebar: { width: t.density.sidebar, minHeight: 0, backgroundColor: t.color.sidebar, borderEndWidth: t.stroke.hairline, borderColor: t.color.line },
	sidebarTitle: { ...t.type.cardTitle, color: t.color.fg, minHeight: t.density.header, paddingHorizontal: t.space.lg, textAlignVertical: "center", lineHeight: t.density.header },
	sidebarBody: { paddingHorizontal: t.space.sm, paddingBottom: t.space.lg, gap: t.space.lg },
	sidebarFooter: { flexDirection: "row", paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

export const AppShell = <M, Main = never, Head = never, Tabs = never, Status = never, Nav = never, Panel = never>(
	h: Native.H<M>,
	options: AppShellOptions<M, Main, Head, Tabs, Status, Nav, Panel>,
) => {
	const s = styles(themeOf(h))
	const layout = layoutOf(h)
	const navigation = options.navigation
	const panel = options.panel
	// the navigation as a column beside the page, or undefined for a drawer
	const beside = navigation !== undefined && sidebarShows(layout) ? navigation : undefined
	const detail = options.detail
	const page = (style: Native.ViewStyle) => h.view.style(style).prop("role", "main").prop("accessibilityLabel", options.mainLabel).children(options.main)
	const second = detail !== undefined && h.view.key("detail").style(s.detail).prop("accessibilityLabel", options.detailLabel).children(detail)
	const hinge = layout.hinge
	// one screen: the bar over the page and its detail; spanned: the page, its bar and tabs on the
	// first screen and the detail on the second, a hinge's width apart
	const content =
		hinge !== null && detail !== undefined
			? h.view.style(s.row).children(
					h.view.key("first").style({ ...s.column, flex: 0, width: hinge.start, marginEnd: hinge.width }).children(options.header, page(s.main), options.status, options.tabs),
					second,
				)
			: h.view.style(s.column).children(
					options.header,
					detail === undefined ? page(s.main) : h.view.style(s.row).children(page(s.list), second),
					options.status,
					beside === undefined && options.tabs,
				)
	return SafeArea(h)
		.style(s.root)
		.prop("testID", options.testID)
		.children(
			beside !== undefined
				? h.view.style(s.row).children(
						h.view.key("sidebar").style(s.sidebar).prop("role", "navigation").children(
							h.text.style(s.sidebarTitle).prop("role", "heading").prop("numberOfLines", 1).children(beside.title),
							h.scroll.style(s.column).contentContainerStyle(s.sidebarBody).children(beside.content),
							beside.footer !== undefined && h.view.style(s.sidebarFooter).children(beside.footer),
						),
						content,
					)
				: content,
			navigation !== undefined &&
				beside === undefined &&
				Sheet(h, {
					key: "navigation",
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
					children: panel.content,
				}),
		)
}
