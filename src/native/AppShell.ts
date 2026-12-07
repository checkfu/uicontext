import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import type * as Native from "@effect/ui-native/Native"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf } from "./Theme.ts"

// AppShell on a phone: the regions of an app's screen, one screen at a time. A bar on top, the page
// (usually the kit's Stack of screens), a tab bar along the bottom, the navigation in a drawer from
// the start edge, and a side panel as a sheet from the bottom. Every region but the page is optional,
// and the shell keeps them inside the safe area. AppFrame fills it with the app's links.
//
//   AppShell(h, { label: "Northstar navigation", header: bar, main: Stack(h, { ... }), tabs: TabBar(h, { ... }),
//     navigation: { open: model.drawer, onOpenChange: (open) => Msg.ChangedDrawer({ open }), title: "Northstar", content: links } })

/** Each type after `M` is what a region needs, such as the Router for the Stack's screens or a tab bar's links. */
export interface AppShellOptions<M, Main = never, Head = never, Tabs = never, Status = never, Nav = never, Panel = never> {
	/** the page: a screen, or the kit's Stack of them */
	readonly main: Native.NoTextInput<M, Main>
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
	main: { flex: 1, minHeight: 0, backgroundColor: t.color.app },
} as const))

export const AppShell = <M, Main = never, Head = never, Tabs = never, Status = never, Nav = never, Panel = never>(
	h: Native.H<M>,
	options: AppShellOptions<M, Main, Head, Tabs, Status, Nav, Panel>,
) => {
	const s = styles(themeOf(h))
	const navigation = options.navigation
	const panel = options.panel
	return SafeArea(h)
		.style(s.root)
		.prop("testID", options.testID)
		.children(
			options.header,
			h.view.style(s.main).prop("role", "main").prop("accessibilityLabel", options.mainLabel).children(options.main),
			options.status,
			options.tabs,
			navigation !== undefined &&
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
					title: panel.label,
					onOpenChange: (open) => (open ? undefined : panel.closed),
					children: panel.content,
				}),
		)
}
