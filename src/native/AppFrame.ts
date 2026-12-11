import { Link } from "@effect/ui-native/kit/Link"
import { Pan } from "@effect/ui-native/kit/Pan"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { View } from "effect/ui"
import { formatNumber } from "../domain/Format.ts"
import { dragBefore, type FrameAccount, type FrameCreate, type FrameLink, type FrameMove, type FrameSection, frameSectionId, stepBefore } from "../frame.ts"
import { labels } from "../locale/labels.ts"
import { appFrameLabels } from "../locale/en/appFrame.ts"
import { pageHeaderLabels } from "../locale/en/pageHeader.ts"
import { shellAt } from "./AppShell.ts"
import { Icon, PathIcon } from "./Icon.ts"
import { fadeInPast, type Page } from "./LargeTitle.ts"
import { type LayoutValue, navigationBeside, WithLayout } from "./Layout.ts"
import { TabBar } from "./TabBar.ts"
import { nested, themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"
import { AccountMenu } from "./AccountMenu.ts"
import { BarActions, type ShownAction } from "./BarActions.ts"
import { ContextMenu, type ContextMenuState } from "./ContextMenu.ts"
import type { MenuEntry, MenuEvents } from "../Menu.core.ts"

const { t } = labels({ ...appFrameLabels, ...pageHeaderLabels })

// AppFrame on a phone: the frame every app shares, over the same routes as the browser's. The app's
// links become a drawer from the start edge, its main places a tab bar, and the page the kit's Stack
// of screens, which NativeRouter fills from the routes.ts the browser uses. A bar on top names the
// screen and leads with the way back on a pushed screen, or the drawer's button on a first one.
//
// The browser's regions map to a phone's: the rail's places are the tab bar, the sidebar is the drawer
// (or the list beside the page on a tablet), the tabs over the page are `tabs` under the bar (a
// SegmentedControl or a TabRow), the side panel is a sheet, and the status bar is a strip over the tab bar.
//
// On a tablet or a phone on its side (under a LayoutProvider, which it reads itself) the links stay beside the page and the tab bar goes, as in the browser. Where the
// window `splits` (Layout.ts), the app can pass the record its list opened as `detail`, beside it.
//
// A screen puts its own buttons in the bar, such as Done while it edits, by reporting them
// (BarActions.ts): the top screen's take the place of `actions` while it shows them.
//
// The app's root holds the stack, as the browser's holds the route:
//
//   const Msg = UiSchema.TaggedEnum({
//     Navigated: { navigation: RouterStack.Navigation(AppRoute) },
//     ChangedDrawer: { open: Schema.Boolean },
//     PressedBack: {},
//     Opened: { href: Schema.String },
//   })
//   export const App = Native.component({ name: "App", props: Schema.Struct({ stack: RouterStack.Stack(AppRoute) }),
//     model: Schema.Struct({ stack: RouterStack.Stack(AppRoute), drawer: Schema.Boolean }), message: Msg,
//     reads: { theme: themeSource, locale: localeSource } }).make({
//     init: ($) => ({ stack: $.props.stack, drawer: false }),
//     update: {
//       // a link from the drawer closes it as the screen changes
//       Navigated: ($, { navigation }) => $.set({ stack: RouterStack.follow(AppRoute, $.model.stack, navigation), drawer: false }),
//       ChangedDrawer: ($, { open }) => $.evolve({ drawer: () => open }),
//       PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
//       Opened: ($, { href }) => Option.match(AppRoute.parse(href), { onNone: () => $.model,
//         onSome: (route) => $.run(Router.push(AppRoute, route).pipe(Command.asNoop)) }),
//     },
//     subscriptions: ({ model }) => [RouterStack.subscription(AppRoute, model.stack, (navigation) => Msg.Navigated({ navigation }))],
//     view: (h, model) => {
//       const top = model.stack[model.stack.length - 1]!.route
//       return AppFrame(h, {
//         app: { name: "Northstar", mark: "N", href: "/" },
//         sections, tabBar: [inbox, issues, you], current: currentLink(top), title: titleOf(top),
//         navigate: (href) => Msg.Opened({ href }),
//         drawer: { open: model.drawer, onOpenChange: (open) => Msg.ChangedDrawer({ open }) },
//         back: model.stack.length > 1 ? { onPress: Msg.PressedBack() } : undefined,
//         main: Stack(h, { entries: model.stack, screen: (s, { route }) => AppRoute.match(route, { ... }) }),
//       })
//     },
//   })
//
//   NativeApp.register(NativeApp.mount(App, RouterStack.props(AppRoute)).pipe(
//     Layer.provide(NativeRouter.layer({ routes: AppRoute, prefixes: ["northstar://"] }))))

export type { FrameLink, FrameMove, FrameSection }
export { movedIds } from "../frame.ts"

/** The drawer's link held up to move, and how far it's been dragged; none while `item` is null. */
export interface FrameLift {
	readonly item: string | null
	readonly dy: number
}

/** No link held. */
export const noLift: FrameLift = { item: null, dy: 0 }

/** Each type after `M` is what a slot needs, such as the Router for the Stack's screens in `main`. */
export interface AppFrameOptions<M, Main = never, Panel = never, Top = never, Status = never, Actions = never, Side = never, Views = never> {
	readonly app: { readonly name: string; readonly mark: string; readonly href: string }
	/** the app's links, in the drawer */
	readonly sections: ReadonlyArray<FrameSection>
	/** the id of the link for the current route, in the drawer and the tab bar */
	readonly current: string | undefined
	/** how the drawer's counts show: the number (the default), or a dot */
	readonly badge?: "count" | "dot" | undefined
	/** who's signed in, at the foot of the drawer; with `items` or `signOut` the row opens the account menu */

	readonly account?: FrameAccount<M> | undefined
	/** a control above the drawer's links: a "New issue" button, a search */
	readonly sidebarTop?: Native.NoTextInput<M, Top>
	/** in place of the drawer's links: a list of records. false: no drawer and no button for it */
	readonly sidebar?: Native.NoTextInput<M, Side> | false
	/** the page: the kit's Stack of screens, or one screen */
	readonly main: Native.NoTextInput<M, Main>
	/** the page's accessible name: the screen it shows */
	readonly mainLabel?: string | undefined
	/** beside the page where the window splits: the record the page's list opened, or a hint to pick one */
	readonly detail?: Native.NoTextInput<M, Main>
	/** the detail's title, in a bar over it */
	readonly detailTitle?: string | undefined
	/** an end panel, as a sheet from the bottom: an assistant, a record's details */
	readonly panel?: { readonly open: boolean; readonly label: string; readonly content: Native.NoTextInput<M, Panel>; readonly closed: M } | undefined
	/** the main places, as a tab bar along the bottom: up to five links, each with an icon */
	readonly tabBar?: ReadonlyArray<FrameLink> | undefined
	/** the tab bar's current place, when the drawer lists records rather than the places: `current` by default */
	readonly currentTab?: string | undefined
	/** the drawer's title in place of the app's name: the current section's */
	readonly heading?: string | undefined
	/** a strip over the tab bar: a call you're in, a sync state */
	readonly status?: Native.NoTextInput<M, Status>
	/** over the page's foot, clear of the tab bar: pass the Toaster's toasts here (`children: (toasts) => AppFrame(h, { overlay: toasts })`) */
	readonly overlay?: Native.NoTextInput<M, Status>
	/** the top screen's title, in the bar; leave it out for a screen that draws its own header */
	readonly title?: string | undefined
	/**
	 * on iOS, the first screen's title shows large under the bar, as the system's lists do; false for
	 * a screen that is its own heading, such as a document or a canvas. A pushed screen's is small.
	 */
	readonly largeTitle?: boolean | undefined
	/**
	 * the top screen's page (LargeTitle.ts), when it draws its large title at the top of its list:
	 * the title then scrolls away with the list and the bar's small one fades in. A page with `past`
	 * heads itself (a document): the bar's title fades in past its own, on a pushed screen too
	 */
	readonly page?: Page | undefined
	/** the app's one create action: a "+" at the end of a first screen's bar, named by its label */
	readonly create?: FrameCreate<M> | undefined
	/** buttons at the end of the bar; a screen that reports its own (BarActions.ts) shows them here instead */
	readonly actions?: Native.NoTextInput<M, Actions>
	/** the page's views, under the bar: a SegmentedControl or a TabRow, where the browser has a TabStrip */
	readonly tabs?: Native.NoTextInput<M, Views>
	/**
	 * a long press on a link in the drawer opens its actions in a sheet, as ContextMenu does: the
	 * caller keeps `state`, whose `target` is the link's id. A link with no entries takes no long press
	 */
	readonly linkMenu?: LinkMenu<M> | undefined
	/**
	 * links in a `reorderable` section move: a long press lifts one, a drag carries it and letting go
	 * drops it, without opening it. The caller keeps `lift`; `onChange` gets the new lift, and the
	 * `move` when a link landed somewhere new (store the order with `movedIds`). There, the long press
	 * lifts rather than opening `linkMenu`. Screen readers get Move up and Move down. Needs `navigate`
	 */
	readonly reorder?: { readonly lift: FrameLift; readonly onChange: (lift: FrameLift, move: FrameMove | null) => M } | undefined
	/** whether the drawer is open, and what asks to change it; the caller keeps it */
	readonly drawer?: { readonly open: boolean; readonly onOpenChange: (open: boolean) => M } | undefined
	/**
	 * what a link in the drawer or the tab bar sends, for the app to follow with the Router: push, or
	 * replace for a tab. Without it each link follows itself, pushing its route.
	 */
	readonly navigate?: ((href: string) => M) | undefined
	/** on a pushed screen: what the back button sends (the Router's Back), and the screen it goes back to */
	readonly back?: { readonly onPress: M; readonly label?: string | undefined } | undefined
	/** the screens end in a bar of their own, such as a canvas's tools: the strip under it takes the bar's color */
	readonly bottomBar?: boolean | undefined
	/** `grouped` for a pushed screen of inset groups: its gray ground runs to the bottom edge */
	readonly ground?: "grouped" | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** The actions a long press on a drawer's link offers. */
export interface LinkMenu<M> {
	readonly state: ContextMenuState
	readonly onStateChange: (state: ContextMenuState) => M
	/** the link's actions; none for a link without */
	readonly entries: (link: FrameLink) => ReadonlyArray<MenuEntry>
	readonly onSelect: (event: typeof MenuEvents.Type, link: string) => M | undefined
}

const MENU = "M4 6h16M4 12h16M4 18h16"

// the system's bar: 44 points, and room for two buttons either side of a title in its middle
const BAR = 44
const INLINE_CLEAR = 96
// a bar button's least width, and the space either side of its word
const BAR_BUTTON = 44
const BAR_BUTTON_PAD = 12
// the back button's chevron, gap and padding, and the widest name it keeps before it reads "Back"
const BACK_CHROME = 42
const BACK_NAME_MAX = 72

// widths at the bar's 17-point text: wide scripts take a full em a character
const textWidth = (text: string) => [...text].reduce((sum, ch) => sum + ((ch.codePointAt(0) ?? 0) >= 0x2e80 ? 17 : 8.5), 0)

/**
 * How far the middle title keeps clear of the bar's end, for the words a screen put there: the
 * bar's least, or the buttons' estimated width once they run past it. The bar lays its buttons out
 * beside the title, so a wrong guess moves the title off the middle but never under a button.
 */
export const barEnd = (labels: ReadonlyArray<string>): number =>
	Math.max(INLINE_CLEAR, Math.ceil(labels.reduce((sum, label) => sum + Math.max(BAR_BUTTON, textWidth(label) + BAR_BUTTON_PAD * 2), 0) + 4 * labels.length + 8))

/**
 * What the bar's back button says, and how far the middle title keeps clear of it: the screen under
 * by name while it's short, "Back" once the name would run into the title (as the system's bar does).
 * Widths are estimates at the bar's 17-point text: wide scripts take a full em a character.
 */
export const barBack = (label: string | undefined, fallback: string): { readonly label: string | undefined; readonly clear: number } => {
	const shown = label === undefined ? undefined : textWidth(label) <= BACK_NAME_MAX ? label : fallback
	return { label: shown, clear: Math.max(INLINE_CLEAR, Math.ceil(BACK_CHROME + (shown === undefined ? 0 : textWidth(shown)) + 8)) }
}
// titles in bars grow with the reader's text size up to here; past it they'd crowd out the page
const BAR_TEXT_MAX = 1.6

const styles = themed((t) => ({
	bar: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.xs,
		minHeight: t.density.header,
		paddingHorizontal: t.space.sm,
		borderBottomWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.panel,
	},
	barButton: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: t.space.xxs,
		minWidth: t.density.control,
		height: t.density.control,
		paddingHorizontal: t.space.sm,
		borderRadius: t.corner.control,
	},
	barPressed: { backgroundColor: t.color.hover },
	backLabel: { ...t.type.control, fontSize: t.font.base, color: t.color.accent, maxWidth: 120 },
	title: { ...t.type.cardTitle, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0, paddingHorizontal: t.space.xs },
	actions: { flexDirection: "row", alignItems: "center", gap: t.space.xs, marginStart: "auto" },
	// iOS: a first screen's title is large, on its own line under the bar's buttons, with no line
	// under it; a pushed screen's sits small in the bar's middle, clear of its buttons
	barIos: { minHeight: BAR, paddingHorizontal: t.space.xs },
	barOpen: { borderBottomWidth: 0 },
	// the page's views, under the bar and its title, on the bar's color
	views: {
		// in line with the large title and the page's rows
		paddingHorizontal: t.space.xl,
		paddingBottom: t.space.sm,
		borderBottomWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.panel,
	},
	// over inset groups the bar takes their gray ground
	barGrouped: { backgroundColor: t.color.grouped },
	barLine: { position: "absolute", start: 0, end: 0, bottom: 0, height: t.stroke.hairline, backgroundColor: t.color.line },
	// iOS: the bar's buttons sit in a column at each end, each as wide as the wider of the two, so the
	// title between them stays in the bar's middle and ends in an ellipsis before it reaches either
	side: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	sideEnd: { justifyContent: "flex-end" },
	inlineBox: { flex: 1, minWidth: 0, alignSelf: "stretch", justifyContent: "center" },
	inline: {
		textAlign: "center",
		// fixed shape: the platform's bar title size, as the system draws it
		fontSize: 17,
		// eslint-disable-next-line no-restricted-syntax -- the platform's bar title, as the system draws it
		lineHeight: 22,
		fontWeight: t.weight.semibold,
		// eslint-disable-next-line no-restricted-syntax -- the platform's bar title, as the system draws it
		letterSpacing: -0.4,
		color: t.color.fg,
	},
	large: {
		fontSize: 34,
		// eslint-disable-next-line no-restricted-syntax -- the platform's bar title, as the system draws it
		lineHeight: 41,
		fontWeight: t.weight.bold,
		// eslint-disable-next-line no-restricted-syntax -- the platform's bar title, as the system draws it
		letterSpacing: 0.4,
		color: t.color.fg,
		paddingHorizontal: t.space.xl,
		paddingBottom: t.space.md,
		backgroundColor: t.color.panel,
	},
	// the drawer
	top: { gap: t.space.sm },
	section: { gap: t.space.xxs },
	sectionLabel: { ...t.type.meta, color: t.color.faint, paddingHorizontal: t.space.md, paddingTop: t.space.md, paddingBottom: t.space.xs },
	link: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.navRow,
		paddingHorizontal: t.space.md,
		borderRadius: nested(t.corner.control, t.space.xxs),
	},
	// the current link wears the quiet fill, nothing brighter; a held one answers the finger a step up
	linkCurrent: { backgroundColor: t.color.hover },
	linkPressed: { backgroundColor: t.color.selected },
	// a row held up to move: above its neighbours, lifted off the drawer
	linkLifted: { zIndex: 1, backgroundColor: t.color.overlay, ...t.shadow.menu },
	linkLabel: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	linkLabelCurrent: { fontWeight: t.weight.medium },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, marginHorizontal: t.space.xs },
	count: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	countDot: { width: 6, height: 6, borderRadius: t.corner.pill, backgroundColor: t.color.accent },
	account: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.md },
	avatar: {
		width: 32,
		height: 32,
		borderRadius: t.corner.pill,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: t.color.selected,
	},
	initials: { fontSize: t.font.xs, fontWeight: t.weight.semibold, color: t.color.fg },
	who: { flex: 1, minWidth: 0 },
	whoName: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg },
	whoMeta: { ...t.type.meta, color: t.color.faint },
	// a screen's own buttons: words in the accent, the one that ends a task in bold
	barAction: { minWidth: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", paddingHorizontal: t.space.sm, borderRadius: t.corner.control },
	barActionLabel: { ...t.type.control, fontSize: t.font.base, color: t.color.accent },
	barActionPrimary: { fontWeight: t.weight.semibold },
	barActionDanger: { color: t.color.danger },
	barActionDisabled: { opacity: t.state.disabled },
} as const))

const initials = (name: string) => name.split(/\s+/u).map((part) => part[0] ?? "").join("").slice(0, 2).toUpperCase()

/** How far a row steps aside while another is carried past it: a row's pitch toward the carried one's old place. */
const shiftOf = (ids: ReadonlyArray<string>, id: string, lift: FrameLift, pitch: number) => {
	if (lift.item === null || lift.item === id) return 0
	const from = ids.indexOf(lift.item)
	const at = ids.indexOf(id)
	if (from === -1 || at === -1) return 0
	const to = Math.max(0, Math.min(ids.length - 1, from + Math.round(lift.dy / pitch)))
	return from < at && at <= to ? -pitch : to <= at && at < from ? pitch : 0
}

export const AppFrame = <M, Main = never, Panel = never, Top = never, Status = never, Actions = never, Side = never, Views = never>(
	h: Native.H<M>,
	options: AppFrameOptions<M, Main, Panel, Top, Status, Actions, Side, Views>,
) => {
	const frame = (bar: ScreenBar) => WithLayout(h, { key: "frame", view: (layout) => frameAt(h, options, layout, bar) })
	// the screens report their bar buttons to it; it hands the frame the top one's
	return BarActions(h, { key: "bar", props: {}, view: frame }) as unknown as ReturnType<typeof frame>
}

/** What the frame gets from the screens: their bar buttons, and how a press reaches one. */
interface ScreenBar {
	readonly main: ReadonlyArray<ShownAction> | undefined
	readonly detail: ReadonlyArray<ShownAction> | undefined
	readonly press: View.Part<"view", [action: ShownAction, pressedStyle?: Native.ViewStyle | undefined]>
}

const frameAt = <M, Main, Panel, Top, Status, Actions, Side, Views>(
	h: Native.H<M>,
	options: AppFrameOptions<M, Main, Panel, Top, Status, Actions, Side, Views>,
	layout: LayoutValue,
	screenBar: ScreenBar,
) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const screenActions = (shown: ReadonlyArray<ShownAction>) =>
		shown.map((action) =>
			screenBar.press(h.view, action, s.barPressed)
				.key(`${action.entry}:${action.id}`)
				.style({ ...s.barAction, ...(action.disabled === true ? s.barActionDisabled : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", action.label)
				.prop("accessibilityState", a11yState({ disabled: action.disabled === true }))
				.prop("testID", `bar-${action.id}`)
				.children(h.text.style({ ...s.barActionLabel, ...(action.tone === "primary" ? s.barActionPrimary : action.tone === "danger" ? s.barActionDanger : {}) }).prop("numberOfLines", 1).prop("maxFontSizeMultiplier", BAR_TEXT_MAX).children(action.label)),
		)
	// the top screen's buttons take the app's place while it shows them
	const create = options.create === undefined || options.back !== undefined
		? null
		: Pressable(h, { onPress: options.create.pressed, props: { ...pressFeedback(s.barPressed), hitSlop: 4 } })
				.key("create")
				.style(s.barButton)
				.prop("role", "button")
				.prop("accessibilityLabel", options.create.label)
				.prop("testID", "bar-create")
				.children(Icon(h, "plus", { size: 22, color: theme.color.accent }))
	const actions = screenBar.main !== undefined ? screenActions(screenBar.main) : options.actions
	const barCreate = screenBar.main !== undefined ? null : create
	const { app, current, drawer, account } = options
	// `sidebar: false` leaves the drawer out, and its button
	const nav = options.sidebar === false ? undefined : drawer
	// on a tablet the links stay beside the page: no drawer to open, and the tab bar's places join them
	const beside = nav !== undefined && navigationBeside(layout, options.detail !== undefined)
	const close = nav === undefined ? undefined : nav.onOpenChange(false)

	// a link in the drawer: the app follows it, or the Router does; the drawer closes as the screen changes
	const menu = options.linkMenu
	const reorder = options.reorder
	// rows in a section sit this far apart, for where a carried one lands
	const pitch = theme.density.navRow + theme.space.xxs
	type Moving = { readonly section: string; readonly ids: ReadonlyArray<string> }
	const link = (item: FrameLink, moving?: Moving) => {
		const here = item.id === current
		const lifted = moving !== undefined && reorder?.lift.item === item.id
		// a long press opens its actions, and the row stays marked while they're open; in a section
		// that reorders, it lifts the row instead
		const longPress = moving !== undefined && reorder !== undefined ? { onLongPress: reorder.onChange({ item: item.id, dy: 0 }, null) }
			: menu !== undefined && menu.entries(item).length > 0 ? { onLongPress: menu.onStateChange({ open: true, target: item.id, submenu: null }) } : {}
		const shift = moving === undefined || reorder === undefined ? 0 : shiftOf(moving.ids, item.id, reorder.lift, pitch)
		const style = {
			...s.link,
			...(here || lifted || (menu?.state.open === true && menu.state.target === item.id) ? s.linkCurrent : {}),
			...(lifted ? { ...s.linkLifted, transform: [{ translateY: reorder!.lift.dy }, { scale: 1.02 }] } : shift !== 0 ? { transform: [{ translateY: shift }] } : {}),
		}
		const said = item.count !== undefined ? `${item.label}, ${formatNumber(item.count)}` : item.value !== undefined ? `${item.label}, ${item.value}` : item.label
		const body = [
			item.dot !== undefined
				? h.view.style({ ...s.dot, backgroundColor: item.dot })
				: item.icon !== undefined && Icon(h, item.icon, { size: 18, color: item.tint ?? (here ? theme.color.fg : theme.color.muted) }),
			h.text.style({ ...s.linkLabel, ...(here ? s.linkLabelCurrent : {}) }).prop("numberOfLines", 1).children(item.label),
			item.count !== undefined && (options.badge === "dot"
				? item.count > 0 && h.view.style(s.countDot).prop("importantForAccessibility", "no")
				: h.text.style(s.count).prop("importantForAccessibility", "no").children(formatNumber(item.count))),
			item.count === undefined && item.value !== undefined && h.text.style(s.count).prop("importantForAccessibility", "no").children(item.value),
		]
		if (moving === undefined || reorder === undefined || options.navigate === undefined) {
			if (options.navigate !== undefined) {
				return Pressable(h, { onPress: options.navigate(item.href), ...longPress, props: { ...pressFeedback(s.linkPressed) } })
					.key(item.id)
					.style(style)
					.prop("role", "link")
					.prop("accessibilityLabel", said)
					.prop("accessibilityState", a11yState({ selected: here }))
					.children(...body)
			}
			return Link(h, { href: item.href, ...(close === undefined ? {} : { onPress: close }), ...longPress, props: { ...pressFeedback(s.linkPressed) } })
				.key(item.id)
				.style(style)
				.prop("role", "link")
				.prop("accessibilityLabel", said)
				.prop("accessibilityState", a11yState({ selected: here }))
				.children(...body)
		}
		const step = (steps: number) => {
			const to = stepBefore(moving.ids, item.id, steps)
			return to === undefined ? undefined : reorder.onChange(reorder.lift, { section: moving.section, item: item.id, before: to.before })
		}
		const index = moving.ids.indexOf(item.id)
		const moves = [
			...(index > 0 ? [{ name: "moveUp", label: t(h, "appFrame.moveUp") }] : []),
			...(index < moving.ids.length - 1 ? [{ name: "moveDown", label: t(h, "appFrame.moveDown") }] : []),
		]
		const drop = (dy: number) => {
			const to = dragBefore(moving.ids, item.id, dy, pitch)
			return reorder.onChange({ item: null, dy: 0 }, to === undefined ? null : { section: moving.section, item: item.id, before: to.before })
		}
		// the pan answers only once a long press has lifted the row; until then the drawer scrolls
		return Pan(h, {
			element: Pressable(h, { onPress: options.navigate(item.href), ...longPress, props: { ...pressFeedback(s.linkPressed) } })
				.style(style)
				.prop("role", "link")
				.prop("accessibilityLabel", said)
				.prop("accessibilityState", a11yState({ selected: here }))
				.prop("testID", `frame-link-${item.id}`)
				.prop("accessibilityActions", moves)
				.on("accessibilityAction", ({ actionName }) => (actionName === "moveUp" ? step(-1) : actionName === "moveDown" ? step(1) : undefined)),
			props: { threshold: lifted ? 0 : 10_000, capture: lifted },
			onMove: (g) => (lifted ? reorder.onChange({ item: item.id, dy: g.dy }, null) : undefined),
			onEnd: (g) => (lifted ? drop(g.dy) : undefined),
			onCancel: () => (lifted ? reorder.onChange({ item: null, dy: 0 }, null) : undefined),
		})
			.key(item.id)
			.children(...body)
	}
	const linked = new Set(options.sections.flatMap((section) => section.items.map((item) => item.id)))
	const tabsOnly = beside ? (options.tabBar ?? []).filter((tab) => !linked.has(tab.id)) : []
	const sections = tabsOnly.length === 0 ? options.sections : [{ items: tabsOnly }, ...options.sections]
	const drawn =
		options.sidebar !== undefined && options.sidebar !== false
			? options.sidebar
			: sections.map((section, index) =>
					h.view
						.key(section.label ?? `section-${index}`)
						.style(s.section)
						.children(
							section.label !== undefined && h.text.style(s.sectionLabel).prop("role", "heading").children(section.label),
							reorder !== undefined && section.reorderable === true && section.items.length > 1
								? section.items.map((item) => link(item, { section: frameSectionId(section, index), ids: section.items.map((i) => i.id) }))
								: section.items.map((item) => link(item)),
						),
				)

	const heldLink = menu === undefined || menu.state.target === null ? undefined : sections.flatMap((section) => section.items).find((item) => item.id === menu.state.target)
	const links =
		menu === undefined
			? drawn
			: ContextMenu(h, {
					key: "link-menu",
					state: menu.state,
					onStateChange: menu.onStateChange,
					title: heldLink?.label,
					entries: heldLink === undefined ? [] : menu.entries(heldLink),
					onSelect: (event, target) => (target === null ? undefined : menu.onSelect(event, target)),
					view: () => h.view.style(s.top).children(drawn),
				})

	const back = options.back
	const backFit = barBack(back?.label, t(h, "appFrame.back"))
	const lead =
		back !== undefined
			? Pressable(h, { onPress: back.onPress, props: { ...pressFeedback(s.barPressed), hitSlop: 4 } })
					.key("back")
					.style(s.barButton)
					.prop("role", "button")
					.prop("accessibilityLabel", back.label === undefined ? t(h, "appFrame.back") : t(h, "pageHeader.back", { screen: back.label }))
					.children(
						Icon(h, "back", { size: 20, color: theme.color.accent }),
						backFit.label !== undefined && h.text.style(s.backLabel).prop("numberOfLines", 1).prop("maxFontSizeMultiplier", BAR_TEXT_MAX).prop("importantForAccessibility", "no").children(backFit.label),
					)
			: nav !== undefined && !beside
				? Pressable(h, { onPress: nav.onOpenChange(true), props: { ...pressFeedback(s.barPressed), hitSlop: 4 } })
						.key("menu")
						.style(s.barButton)
						.prop("role", "button")
						.prop("accessibilityLabel", t(h, "appFrame.showNavigation"))
						.prop("accessibilityState", a11yState({ expanded: nav.open }))
						.children(PathIcon(h, MENU, { size: 22 }))
				: null
	const ios = theme.os === "ios"
	// on iOS a first screen's title is large under the bar; a pushed one's small in its middle
	const large = ios && back === undefined && options.title !== undefined && options.largeTitle !== false
	const title = options.title
	const page = options.page
	const grouped = large && page?.ground === "grouped"
	// on a gray ground the bar is that gray too, so it runs on from the status bar's strip without a seam
	const onGround = grouped || options.ground === "grouped"
	// the small title in the bar's middle: a pushed screen's, or a first screen's once its large
	// title has scrolled under the bar; the large one is then the heading
	const inlineTitle = (text: string, followed?: Page) =>
		h.view.key(followed === undefined ? "inline" : `inline:${followed.scroll}`).style(s.inlineBox).prop("pointerEvents", "none").children(
			h.text.style(s.inline).prop("role", followed === undefined ? "heading" : undefined).prop("numberOfLines", 1).prop("maxFontSizeMultiplier", BAR_TEXT_MAX).children(text),
		)
	const inline =
		title === undefined || (large && page === undefined)
			? null
			// a screen that heads itself (`page.past`) fades it in past its own title, first or pushed
			: page !== undefined && (large || page.past !== undefined)
				? fadeInPast(inlineTitle(title, page).prop("importantForAccessibility", "no-hide-descendants"), page)
				: inlineTitle(title)
	// the iOS bar's three columns: its lead, the title, its end. `clear` is how far the title keeps
	// from either edge, the bar's padding and gap included
	const side = (edge: "start" | "end", clear: number) =>
		h.view.key(edge).style({ ...s.side, ...(edge === "end" ? s.sideEnd : {}), minWidth: Math.max(0, clear - theme.space.xs * 2) })
	const detailClear = screenBar.detail === undefined ? INLINE_CLEAR : barEnd(screenBar.detail.map((action) => action.label))
	const endClear = screenBar.main !== undefined ? barEnd(screenBar.main.map((action) => action.label)) : INLINE_CLEAR
	const views = options.tabs !== undefined
	const bar =
		title === undefined && lead === null && actions === undefined && barCreate === null
			? undefined
			: !ios
				? h.view.style({ ...s.bar, ...(views ? s.barOpen : {}), ...(onGround ? s.barGrouped : {}) }).children(
						lead,
						title !== undefined && (page?.past === undefined
							? h.text.style(s.title).prop("role", "heading").prop("numberOfLines", 1).children(title)
							// a screen that heads itself: its title shows in the bar once its own has scrolled under
							: fadeInPast(h.view.key(`title:${page.scroll}`).style(s.inlineBox).prop("pointerEvents", "none").prop("importantForAccessibility", "no-hide-descendants").children(
								h.text.style({ ...s.title, flex: undefined }).prop("numberOfLines", 1).prop("testID", "bar-title").children(title),
							), page)),
						(actions !== undefined || barCreate !== null) && h.view.style(s.actions).children(actions, barCreate),
					)
				: h.view.children(
						h.view.style({ ...s.bar, ...s.barIos, ...(large || views ? s.barOpen : {}), ...(onGround ? s.barGrouped : {}) }).children(
							side("start", Math.max(backFit.clear, endClear)).children(lead),
							inline ?? h.view.key("inline").style(s.inlineBox),
							side("end", Math.max(backFit.clear, endClear)).children(actions, barCreate),
							large && page !== undefined && fadeInPast(h.view.key(`line:${page.scroll}`).style(s.barLine).prop("pointerEvents", "none"), page),
						),
						large && page === undefined && h.text.style(s.large).prop("role", "heading").prop("numberOfLines", 1).prop("maxFontSizeMultiplier", BAR_TEXT_MAX).children(title),
					)
	const viewsRow = views ? h.view.key("views").style(s.views).children(options.tabs) : null
	const header = bar === undefined ? viewsRow ?? undefined : viewsRow === null ? bar : h.view.children(bar, viewsRow)

	const tabBar = (tabs: ReadonlyArray<FrameLink>) => {
		const items = tabs.map((tab) => ({
			id: tab.id,
			label: tab.label,
			icon: tab.icon ?? "grid",
			...(options.navigate === undefined ? { href: tab.href } : {}),
			...(tab.count === undefined ? {} : { count: tab.count }),
		}))
		const navigate = options.navigate
		const place = options.currentTab ?? current
		return navigate === undefined
			? TabBar(h, { current: place, items })
			: TabBar(h, { current: place, items, onPress: (id) => navigate(tabs.find((tab) => tab.id === id)!.href) })
	}

	const footer =
		account === undefined
			? undefined
			: account.items !== undefined || account.signOut !== undefined
			? h.view.style(s.account).children(AccountMenu(h, {
				key: "account",
				props: {
					person: { id: account.id ?? account.name, name: account.name, kind: "person", ...(account.email === undefined ? {} : { email: account.email }) },
					meta: account.meta,
					side: "top",
					signOut: account.signOut !== undefined,
					...(account.items === undefined ? {} : { items: account.items }),
					...(account.workspace === undefined ? {} : { workspace: account.workspace }),
					...(account.workspaces === undefined ? {} : { workspaces: account.workspaces }),
				},
				onEmit: (event) => event._tag === "RequestedSignOut" ? account.signOut : event._tag === "RequestedItem" ? account.picked?.(event.id) : account.switched?.(event.id),

			}))
			: h.view.style(s.account).children(
					h.view.style(s.avatar).prop("importantForAccessibility", "no-hide-descendants").children(h.text.style(s.initials).children(initials(account.name))),
					h.view.style(s.who).children(
						h.text.style(s.whoName).prop("numberOfLines", 1).children(account.name),
						h.text.style(s.whoMeta).prop("numberOfLines", 1).children(account.meta),
					),
				)

	return shellAt(h, {
		main: options.main,
		mainLabel: options.mainLabel,
		...(options.detail === undefined
			? {}
			: {
					detail: options.detail,
					detailLabel: options.detailTitle,
					detailHeader:
						options.detailTitle !== undefined &&
						(theme.os === "ios"
							? h.view.style({ ...s.bar, ...s.barIos }).children(
									side("start", detailClear),
									inlineTitle(options.detailTitle),
									side("end", detailClear).children(screenBar.detail !== undefined && screenActions(screenBar.detail)),
								)
							: h.view.style(s.bar).children(h.text.style(s.title).prop("role", "heading").prop("numberOfLines", 1).children(options.detailTitle), screenBar.detail !== undefined && h.view.style(s.actions).children(screenActions(screenBar.detail)))),
				}),
		header,
		status: options.status,
		overlay: options.overlay,
		bottomBar: options.bottomBar,
		...(onGround ? { ground: "grouped" as const } : {}),
		tabs: options.tabBar === undefined || options.tabBar.length === 0 ? undefined : tabBar(options.tabBar),
		navigation:
			nav === undefined
				? undefined
				: {
						open: nav.open,
						onOpenChange: nav.onOpenChange,
						title: options.heading ?? app.name,
						content: h.view.style(s.top).prop("accessibilityLabel", t(h, "appFrame.nameNavigation", { name: app.name })).children(options.sidebarTop, links),
						footer,
					},
		panel: options.panel,
		testID: options.testID,
	}, layout)
}
