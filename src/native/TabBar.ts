import { Link } from "@effect/ui-native/kit/Link"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { IconName } from "../icons/paths.ts"
import { CountOverlay, countWords } from "./CountBadge.ts"
import { Icon } from "./Icon.ts"
import { alpha, themed, themeOf, pressFeedback } from "./Theme.ts"
import { tabRole } from "./AccessibilityState.ts"

// TabBar: an app's main places along the bottom of a phone screen, each an icon over a short name,
// the current one in the accent. On Android it is the system's navigation bar: a taller tinted bar,
// a pill behind the current tab's icon, and a ripple rather than a dimming press. A tab with an `href` is a link the Router follows; one without
// sends `onPress`; answer it with `switchTab` (layout/stack.ts), which closes the pushed screens and
// starts the tab's place fresh, as the system's tab bars do. A count or a dot sits on the icon's
// corner, and the tab says it too.
//
//   TabBar(h, { current: "inbox", items: [
//     { id: "home", label: "Home", icon: "chat", href: "/" },
//     { id: "inbox", label: "Activity", icon: "bell", href: "/activity", count: 3 },
//     { id: "you", label: "You", icon: "person", href: "/you" } ] })

export interface TabBarItem {
	readonly id: string
	/** one short word under the icon */
	readonly label: string
	readonly icon: IconName
	/** a printed route: a press follows it */
	readonly href?: string | undefined
	/** how many wait there; none shows for 0 */
	readonly count?: number | undefined
	/** what the count counts, singular, for a screen reader: "unread message"; "item" by default */
	readonly noun?: string | undefined
	/** something new there, when the number doesn't matter */
	readonly dot?: boolean | undefined
}

export interface TabBarOptions<M> {
	/** the tab for the screen shown now */
	readonly current: string | undefined
	/** two to five tabs */
	readonly items: ReadonlyArray<TabBarItem>
	/** what a press on a tab without an `href` sends; a press on the current tab sends it too */
	readonly onPress?: ((id: string) => M) | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** The most tabs a bar lays out: more don't fit a phone's width with their names. */
export const MAX_TABS = 5

const styles = themed((t) => ({
	bar: {
		flexDirection: "row",
		alignItems: "stretch",
		borderTopWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.panel,
	},
	tab: {
		flex: 1,
		minWidth: 0,
		minHeight: t.density.control + t.space.md,
		alignItems: "center",
		justifyContent: "center",
		gap: t.space.xxs,
		paddingTop: t.space.sm,
		paddingBottom: t.space.xs,
	},
	pressed: { opacity: t.state.pressed },
	label: { fontSize: t.font.xs, fontWeight: t.weight.medium, color: t.color.muted },
	labelCurrent: { color: t.color.accent },
	// Android's navigation bar: no rule above, the surface a step off the page, 80 tall
	barAndroid: { borderTopWidth: 0, backgroundColor: t.scheme === "dark" ? t.color.raised : t.color.grouped },
	tabAndroid: { paddingTop: t.space.md, paddingBottom: t.space.lg, gap: t.space.xs },
	pill: { width: 64, height: 32, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center" },
	pillCurrent: { backgroundColor: t.scheme === "dark" ? t.color.selected : alpha(t.color.fg, 0.1) },
	labelCurrentAndroid: { color: t.color.fg, fontWeight: t.weight.semibold },
} as const))

// "Activity, 3 unread messages"
const said = (item: TabBarItem) =>
	item.count !== undefined && item.count > 0 ? `${item.label}, ${countWords({ count: item.count, ...(item.noun === undefined ? {} : { noun: item.noun }) })}` : item.label

export const TabBar = <M>(h: Native.H<M>, options: TabBarOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const android = theme.os === "android"
	const tab = android ? { ...s.tab, ...s.tabAndroid } : s.tab
	const feedback = pressFeedback(android ? {} : s.pressed)
	return h.view
		.style(android ? { ...s.bar, ...s.barAndroid } : s.bar)
		.prop("role", "tablist")
		.prop("testID", options.testID)
		.children(
			options.items.slice(0, MAX_TABS).map((item) => {
				const current = item.id === options.current
				const ink = !current ? theme.color.muted : android ? theme.color.fg : theme.color.accent
				const icon = Icon(h, item.icon, { size: android ? 24 : 22, color: ink })
				const glyph =
					item.count !== undefined || item.dot === true
						// centered like a bare icon: the overlay's anchor hugs its icon at the start otherwise
						// the tab's label says the count, so the badge is drawn, not read
						? CountOverlay(h, { tone: "alert", ...(item.count === undefined ? {} : { count: item.count }), ...(item.dot === true ? { dot: true } : {}) }, icon).style({ alignSelf: "center" }).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true)
						: icon
				const content = [
					android ? h.view.style({ ...s.pill, ...(current ? s.pillCurrent : {}) }).children(glyph) : glyph,
					// five tabs share the bar's width: on iOS a tab's name keeps its size, as the system's tab bar
					// does, and on Android it grows only a little
					h.text.style({ ...s.label, ...(current ? (android ? s.labelCurrentAndroid : s.labelCurrent) : {}) }).prop("numberOfLines", 1).prop("maxFontSizeMultiplier", android ? 1.3 : 1).children(item.label),
				]
				const press = options.onPress === undefined ? {} : { onPress: options.onPress(item.id) }
				const state = { selected: current }
				// a link the Router follows, sending `onPress` too; the current tab only sends `onPress`
				if (item.href !== undefined && !current) {
					return Link(h, { href: item.href, ...press, props: { ...feedback } })
						.key(item.id)
						.style(tab)
						.prop("role", tabRole(themeOf(h).os))
						.prop("accessibilityLabel", said(item))
						.prop("accessibilityState", state)
						.children(...content)
				}
				return Pressable(h, { ...press, props: { ...feedback } })
					.key(item.id)
					.style(tab)
					.prop("role", tabRole(themeOf(h).os))
					.prop("accessibilityLabel", said(item))
					.prop("accessibilityState", state)
					.children(...content)
			}),
		)
}
