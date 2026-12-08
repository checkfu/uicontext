import { Link } from "@effect/ui-native/kit/Link"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { IconName } from "../icons/paths.ts"
import { CountOverlay, countWords } from "./CountBadge.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { tabRole } from "./AccessibilityState.ts"

// TabBar: an app's main places along the bottom of a phone screen, each an icon over a short name,
// the current one in the accent. A tab with an `href` is a link the Router follows; one without
// sends `onPress`. A count or a dot sits on the icon's corner, and the tab says it too.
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
	readonly onPress?: (id: string) => M
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string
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
	pressed: { opacity: 0.6 },
	label: { fontSize: t.font.xs, fontWeight: t.weight.medium, color: t.color.muted },
	labelCurrent: { color: t.color.accent },
} as const))

// "Activity, 3 unread messages"
const said = (item: TabBarItem) =>
	item.count !== undefined && item.count > 0 ? `${item.label}, ${countWords({ count: item.count, ...(item.noun === undefined ? {} : { noun: item.noun }) })}` : item.label

export const TabBar = <M>(h: Native.H<M>, options: TabBarOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	return h.view
		.style(s.bar)
		.prop("role", "tablist")
		.prop("testID", options.testID)
		.children(
			options.items.slice(0, MAX_TABS).map((item) => {
				const current = item.id === options.current
				const ink = current ? theme.color.accent : theme.color.muted
				const icon = Icon(h, item.icon, { size: 22, color: ink })
				const content = [
					item.count !== undefined || item.dot === true
						// centered like a bare icon: the overlay's anchor hugs its icon at the start otherwise
						// the tab's label says the count, so the badge is drawn, not read
						? CountOverlay(h, { tone: "alert", ...(item.count === undefined ? {} : { count: item.count }), ...(item.dot === true ? { dot: true } : {}) }, icon).style({ alignSelf: "center" }).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true)
						: icon,
					// a tab's name grows only a little with the reader's text size: five share the bar's width
					h.text.style({ ...s.label, ...(current ? s.labelCurrent : {}) }).prop("numberOfLines", 1).prop("maxFontSizeMultiplier", 1.3).children(item.label),
				]
				const press = options.onPress === undefined ? {} : { onPress: options.onPress(item.id) }
				const state = { selected: current }
				// a link the Router follows, sending `onPress` too; the current tab only sends `onPress`
				if (item.href !== undefined && !current) {
					return Link(h, { href: item.href, ...press, props: { ...pressFeedback(s.pressed) } })
						.key(item.id)
						.style(s.tab)
						.prop("role", tabRole(themeOf(h).os))
						.prop("accessibilityLabel", said(item))
						.prop("accessibilityState", state)
						.children(...content)
				}
				return Pressable(h, { ...press, props: { ...pressFeedback(s.pressed) } })
					.key(item.id)
					.style(s.tab)
					.prop("role", tabRole(themeOf(h).os))
					.prop("accessibilityLabel", said(item))
					.prop("accessibilityState", state)
					.children(...content)
			}),
		)
}
