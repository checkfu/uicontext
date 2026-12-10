import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { countLabels } from "../locale/en/count.ts"
import { searchLabels } from "../locale/en/search.ts"
import { SearchListLogic, SearchListMessage, type SearchListItem, searchListMatches } from "../SearchList.core.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { SearchListEvents, SearchListItem, SearchListProps } from "../SearchList.core.ts"

const { t } = labels({ ...searchLabels, "count.result.one": countLabels["count.result.one"], "count.result.other": countLabels["count.result.other"] })

// Search List on a phone: a search field over a list you pick one from, for a sheet or a screen:
// "Merge into…", "Move to project…". Typing filters the list on each item's key, label and detail;
// a tap picks. The same rules and events as the browser's (../SearchList.core.ts); with
// `filter: "none"` the app filters on `Searched`. Past 50 items the list draws only what's on screen.
//
//   SearchList(h, { props: { label: "Find a ticket", items }, onEmit: { Picked: ({ value }) => Msg.PickedTarget({ id: value }), Searched: () => undefined } })

const styles = themed((t) => ({
	root: { gap: t.space.sm, minWidth: 0, flexShrink: 1 },
	field: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.sm,
		minHeight: t.density.control,
		paddingHorizontal: t.space.md,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
		backgroundColor: t.color.panel,
	},
	input: { ...t.type.body, fontSize: t.font.lg, lineHeight: undefined, flex: 1, minHeight: t.density.control, color: t.color.fg },
	list: { flexShrink: 1 },
	item: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.sm, paddingHorizontal: t.space.md, borderRadius: t.corner.control, borderCurve: "continuous" },
	pressed: { backgroundColor: t.color.hover },
	selected: { backgroundColor: t.color.selected },
	disabled: { opacity: t.state.disabled },
	key: { ...t.type.body, color: t.color.faint, fontVariant: ["tabular-nums"] },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	label: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	detail: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	empty: { ...t.type.body, color: t.color.muted, paddingVertical: t.space.md, paddingHorizontal: t.space.md },
	status: { height: 0, opacity: 0 },
} as const))

export const SearchList = Native.component(SearchListLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const shown = props.filter === "none" ? props.items : searchListMatches(props.items, model.query)
		const typed = model.query.trim()

		const row = (item: SearchListItem) => {
			const selected = props.selected === item.value
			const disabled = item.disabled === true
			return Pressable(h, disabled ? {} : { onPress: SearchListMessage.Picked({ value: item.value }), props: { ...pressFeedback(s.pressed) } })
				.key(item.value)
				.style({ ...s.item, ...(selected ? s.selected : {}), ...(disabled ? s.disabled : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", [item.key, item.label, item.detail].filter((x) => x !== undefined).join(", "))
				.prop("accessibilityState", a11yState({ selected, disabled }))
				.prop("testID", `search-list-${item.value}`)
				.children(
					item.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, item.glyph)),
					item.key !== undefined && h.text.style(s.key).children(item.key),
					h.view.style(s.text).children(
						h.text.style(s.label).prop("numberOfLines", 1).children(item.label),
						item.detail !== undefined && h.text.style(s.detail).prop("numberOfLines", 1).children(item.detail),
					),
					selected && Icon(h, "check", { size: 18, color: theme.color.accent }),
				)
		}

		return h.view.style(s.root).children(
			h.view.style(s.field).children(
				Icon(h, "search", { size: 16, color: theme.color.muted }),
				h.input
					.key(`field-${theme.scheme}`)
					.style(s.input)
					.value(model.query)
					.placeholder(props.placeholder)
					.prop("placeholderTextColor", theme.color.faint)
					.prop("selectionColor", theme.color.accent)
					.prop("autoCapitalize", "none")
					.prop("autoCorrect", false)
					.prop("returnKeyType", "search")
					.prop("accessibilityLabel", props.label)
					.prop("testID", "search-list-field")
					.on("input", ({ value }) => SearchListMessage.Typed({ query: value })),
			),
			shown.length === 0 && h.text.style(s.empty).children(props.empty ?? t(h, "search.noResultsForQuery", { query: typed })),
			shown.length > 0 &&
				(shown.length <= 50
					? h.scroll.style(s.list).keyboardShouldPersistTaps("handled").prop("accessibilityLabel", props.label).children(shown.map(row))
					: VirtualList(h, {
							props: { keys: shown.map((i) => i.value), itemSize: theme.density.row },
							view: (list) =>
								list
									.list(h.scroll.style(s.list).keyboardShouldPersistTaps("handled").prop("accessibilityLabel", props.label))
									.children(list.items.map((index) => list.item({ element: row(shown[index]!), index }))),
						})),
			// the count, said as it changes
			h.text
				.style(s.status)
				.prop("accessibilityLiveRegion", "polite")
				.children(typed === "" ? "" : t(h, shown.length === 1 ? "count.result.one" : "count.result.other", { n: shown.length })),
		)
	},
})
