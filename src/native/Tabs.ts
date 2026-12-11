import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { formatNumber } from "../domain/Format.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { tabRole } from "./AccessibilityState.ts"

// Tabs on a phone: a row of tabs over their panels, the current one a lifted chip on a quiet well, or
// marked by a bar under it along a rule. The row scrolls sideways when the tabs outgrow the screen.
// A press picks; the caller keeps `value`. Only the current panel is drawn, unless a tab keeps its
// panel mounted.
//
//   Tabs(h, { label: "Views", value: model.tab, onChange: (tab) => Msg.ChangedTab({ tab }),
//     items: [{ value: "open", label: "Open", count: 4 }, { value: "done", label: "Done" }],
//     panel: (tab) => IssueList(h, { filter: tab }) })
//
// TabRow is the row alone, for a list that carries its tabs in its header and scrolls them away.

export interface TabItem<V extends string> {
	readonly value: V
	readonly label: string
	/** a short glyph before the label, such as "☰"; hidden from screen readers */
	readonly glyph?: string | undefined
	/** How many it holds, after the label: unread mail, open runs. None shows for 0. */
	readonly count?: number | undefined
	readonly disabled?: boolean | undefined
	/** Keep this tab's panel mounted while another tab is selected. */
	readonly keepMounted?: boolean | undefined
}

export interface TabsOptions<M, V extends string, R = never> {
	/** names the tabs among others in the same view; needed for more than one */
	readonly key?: string | undefined
	/** The tab list's accessible name: "Views". */
	readonly label: string
	/** The selected tab's value, or null for none. The caller keeps it. */
	readonly value: V | null
	/** The tabs, each with a value, a label and an optional glyph. */
	readonly items: ReadonlyArray<TabItem<V>>
	/** The message for a tab the person picked. */
	readonly onChange: (value: V) => M
	/** Draws the panel for a tab's value. */
	readonly panel: (value: V) => Native.NoTextInput<M, R>
	/** `shared` keeps one panel mounted across tabs, for tabs that change the data of one continuing view; otherwise each tab has its own panel. */
	readonly panelMode?: "shared" | undefined
	/** Controls at the end of the tab row, such as a filter or a New button. */
	readonly actions?: Native.NoTextInput<M, R> | undefined
	/** Content between the tab row and the panels, such as a toolbar. */
	readonly beforePanels?: Native.NoTextInput<M, R> | undefined
	/**
	 * `segmented` by default on iOS: a lifted chip on a gray well. `underline` sets the tabs along a
	 * rule and is Android's default, as its tabs are. `pills` is the web's look for a page's views: a
	 * row of pills, the current one filled.
	 */
	readonly variant?: "pills" | "segmented" | "underline" | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { flex: 1, minHeight: 0, gap: t.space.md },
	toolbar: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	underToolbar: { borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	scroller: { flexGrow: 0, flexShrink: 1 },
	list: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.xxs,
		padding: t.space.xxs,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.control + 4,
		backgroundColor: t.color.raised,
	},
	underList: { gap: t.space.xl, padding: 0, borderWidth: 0, borderRadius: 0, backgroundColor: "transparent" },
	tab: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.sm,
		minHeight: t.density.control - 4,
		paddingHorizontal: t.space.lg,
		borderWidth: t.stroke.hairline,
		borderColor: "transparent",
		borderRadius: t.corner.control - 2,
	},
	current: { backgroundColor: t.color.panel, borderColor: t.color.line, ...t.shadow.control },
	pillList: { gap: t.space.xxs, padding: 0, borderWidth: 0, borderRadius: 0, backgroundColor: "transparent" },
	pillTab: { minHeight: t.density.control, paddingHorizontal: t.space.md, borderWidth: 0, borderRadius: t.corner.pill },
	pillCurrent: { backgroundColor: t.color.selected },
	pillPressed: { backgroundColor: t.color.pressed },
	underTab: { minHeight: t.density.control, paddingHorizontal: 0, borderWidth: 0, borderRadius: 0, borderBottomWidth: 2, borderBottomColor: "transparent" },
	underCurrent: { borderBottomColor: t.color.fg },
	pressed: { transform: [{ scale: t.motion.press }] },
	underPressed: { opacity: t.state.pressed },
	disabled: { opacity: t.state.disabled },
	label: { ...t.type.control, fontSize: t.font.sm, color: t.color.muted },
	labelCurrent: { color: t.color.fg },
	glyph: { fontSize: t.font.sm, color: t.color.muted },
	count: {
		minWidth: 18,
		height: 18,
		paddingHorizontal: 5,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: t.corner.pill,
		backgroundColor: t.color.hover,
	},
	countCurrent: { backgroundColor: t.color.fg },
	countText: { fontSize: t.font.xs, color: t.color.muted, fontVariant: ["tabular-nums"] },
	countTextCurrent: { color: t.color.panel },
	actions: { flexDirection: "row", alignItems: "center", gap: t.space.sm, marginStart: "auto" },
	panel: { flex: 1, minHeight: 0 },
	hidden: { display: "none" },
} as const))

/**
 * What the row alone needs: the tabs, what a pick sends, and controls at its end. Given `inset`, the
 * row reaches the screen's edges and keeps that much room before the first tab and after the last,
 * so tabs that don't fit scroll off the screen's edge rather than stopping short of it.
 */
export type TabRowOptions<M, V extends string, R = never> = Pick<TabsOptions<M, V, R>, "label" | "value" | "items" | "onChange" | "actions" | "variant" | "testID"> & {
	readonly inset?: number | undefined
}

/** The row of tabs without panels: the caller draws what the current tab shows. */
export const TabRow = <M, V extends string, R = never>(h: Native.H<M>, options: TabRowOptions<M, V, R>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const under = options.variant === "underline" || (options.variant === undefined && theme.os === "android")
	const pills = options.variant === "pills"
	const listStyle = { ...s.list, ...(under ? s.underList : pills ? s.pillList : {}) }
	const tab = (item: TabItem<V>) => {
		const current = item.value === options.value
		const disabled = item.disabled === true
		const counted = item.count !== undefined && item.count > 0
		// a disabled Pressable would replace the state with its own, so an inert tab just has no press
		return Pressable(h, disabled || current ? {} : { onPress: options.onChange(item.value), props: { ...pressFeedback(under ? s.underPressed : pills ? s.pillPressed : s.pressed) } })
			.key(item.value)
			.style({
				...s.tab,
				...(under ? s.underTab : pills ? s.pillTab : {}),
				...(current ? (under ? s.underCurrent : pills ? s.pillCurrent : s.current) : {}),
				...(disabled ? s.disabled : {}),
			})
			.prop("role", tabRole(themeOf(h).os))
			.prop("accessibilityState", disabled ? { selected: current, disabled: true } : { selected: current })
			.prop("accessibilityLabel", counted ? `${item.label} ${formatNumber(item.count!)}` : item.label)
			.children(
				item.glyph !== undefined && h.text.style(s.glyph).prop("importantForAccessibility", "no").children(item.glyph),
				h.text.style({ ...s.label, ...(current ? s.labelCurrent : {}) }).prop("numberOfLines", 1).children(item.label),
				counted &&
					h.view.style({ ...s.count, ...(current ? s.countCurrent : {}) }).prop("importantForAccessibility", "no-hide-descendants").children(
						h.text.style({ ...s.countText, ...(current ? s.countTextCurrent : {}) }).children(formatNumber(item.count!)),
					),
			)
	}
	return h.view.style({ ...s.toolbar, ...(under ? s.underToolbar : {}) }).prop("testID", options.testID).children(
		h.scroll
			.horizontal()
			.style(s.scroller)
			.prop("showsHorizontalScrollIndicator", false)
			.contentContainerStyle(options.inset === undefined ? listStyle : { paddingHorizontal: options.inset })
			.prop("role", "tablist")
			.prop("accessibilityLabel", options.label)
			.children(options.inset === undefined ? options.items.map(tab) : [h.view.key(":tabs").style(listStyle).children(options.items.map(tab))]),
		options.actions !== undefined && h.view.style(s.actions).children(options.actions),
	)
}

export const Tabs = <M, V extends string, R = never>(h: Native.H<M>, options: TabsOptions<M, V, R>) => {
	const s = styles(themeOf(h))
	const shared = options.panelMode === "shared"
	// the test id names the whole, not the row
	const { testID: _testID, ...row } = options
	const panels = shared
		? options.value === null
			? null
			: h.view.key("shared-panel").style(s.panel).prop("role", "tabpanel").prop("accessibilityLabel", options.items.find((item) => item.value === options.value)?.label).children(options.panel(options.value))
		: options.items
				.filter((item) => item.value === options.value || item.keepMounted === true)
				.map((item) => {
					const current = item.value === options.value
					return h.view
						.key(`panel:${item.value}`)
						.style(current ? s.panel : { ...s.panel, ...s.hidden })
						.prop("role", "tabpanel")
						.prop("accessibilityLabel", item.label)
						.prop("importantForAccessibility", current ? "auto" : "no-hide-descendants")
						.prop("accessibilityElementsHidden", !current)
						.children(options.panel(item.value))
				})
	const root = h.view
		.style(s.root)
		.prop("testID", options.testID)
		.children(
			TabRow(h, row),
			options.beforePanels,
			panels,
		)
	return options.key === undefined ? root : root.key(options.key)
}
