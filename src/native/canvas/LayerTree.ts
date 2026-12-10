import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { iconOf, kindIcons, LayerTreeLogic, LayerTreeMessage, rowsOf } from "../../canvas/LayerTree.core.ts"
import { ancestorsOf, indexScene } from "../../canvas/Scene.ts"
import { labels } from "../../locale/labels.ts"
import { layerTreeLabels } from "../../locale/en/layerTree.ts"
import { a11yState } from "../AccessibilityState.ts"
import { PathIcon } from "../Icon.ts"
import { themed, themeOf, pressFeedback } from "../Theme.ts"
import { EmptyState } from "../EmptyState.ts"

const { t } = labels(layerTreeLabels)

// A canvas's layers on a phone or a tablet: the browser's tree and rules (../../canvas/LayerTree.core.ts)
// with a finger. Tap a row to select it, long-press it to rename it; the chevron opens a container.
// Hide and lock sit on every row; the selected row also brings its layer forward or sends it back,
// a finger's way to reorder. Only the rows near the view are built, so a file of thousands of layers
// opens its panel as fast as one of ten; the one layer selected scrolls into view.

const eye = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"
const eyeOff = "M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.3 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6"
const lock = "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3"
const unlock = "M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2"
const chevron = "m9 6 6 6-6 6"
const up = "M12 19V5m-6 6 6-6 6 6"
const down = "M12 5v14m6-6-6 6-6-6"

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.control, paddingEnd: t.space.xs, borderRadius: t.corner.control },
	selected: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	// the row's own press: its icon and name, the full height of the row
	open: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: t.space.xs, alignSelf: "stretch", borderRadius: t.corner.control },
	name: { ...t.type.body, flex: 1, color: t.color.fg },
	frameName: { fontWeight: t.weight.semibold },
	faded: { color: t.color.faint },
	input: { ...t.type.body, flex: 1, color: t.color.fg, paddingVertical: t.space.xxs, paddingHorizontal: t.space.xs, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.info, backgroundColor: t.color.panel },
	button: { width: t.density.chip + t.space.lg, height: t.density.chip + t.space.lg, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	spacer: { width: 36 },
	empty: { ...t.type.body, color: t.color.faint, padding: t.space.lg },
	// a panel of its own inside a sheet that scrolls: bounded, so it scrolls itself
	list: { maxHeight: 480 },
	search: { ...t.type.body, color: t.color.fg, minHeight: t.density.control, paddingHorizontal: t.space.sm, marginBottom: t.space.xs, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
} as const))

/**
 * The layer tree, finished for native: the same props, rules and events as the browser's `LayerTree`.
 *
 *   LayerTree(h, { props: { label: "Layers", shapes, selection },
 *     onEmit: { RequestedSelect: ..., RequestedChange: ... } })
 */
export const LayerTree = /* @__PURE__ */ Native.component(LayerTreeLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const rows = rowsOf(props, model)
		const index = indexScene(props.shapes)
		const selected = new Set(props.selection)
		const editable = props.readOnly !== true
		if (props.shapes.length === 0) return EmptyState(h, { title: t(h, "layerTree.noLayersYet"), hint: t(h, "layerTree.drawToStart"), density: "compact" })
		const searching = model.query.trim() !== ""
		const search = h.input
			.key("search")
			.style(s.search)
			.value(model.query)
			.prop("placeholder", t(h, "layerTree.search"))
			.prop("placeholderTextColor", theme.color.faint)
			.prop("accessibilityLabel", t(h, "layerTree.search"))
			.prop("returnKeyType", "search")
			.prop("clearButtonMode", "while-editing")
			.prop("autoCorrect", false)
			.prop("autoCapitalize", "none")
			.prop("testID", "layers-search")
			.on("input", ({ value }) => LayerTreeMessage.TypedQuery({ query: value }))
		if (rows.length === 0) return h.view.children(search, h.text.style(s.empty).prop("role", "status").children(t(h, "layerTree.noMatch")))
		const button = (key: string, id: string, label: string, d: string, onPress: typeof LayerTreeMessage.Type, pressed?: boolean) =>
			Pressable(h, { onPress, props: { ...pressFeedback(s.pressed) } })
				.key(key)
				.style(s.button)
				.prop("role", "button")
				.prop("accessibilityLabel", label)
				.prop("accessibilityState", a11yState(pressed === undefined ? {} : { selected: pressed }))
				.prop("testID", `layer-${key}-${id}`)
				.children(PathIcon(h, d, { size: 16, color: theme.color.muted }))
		const draw = (row: (typeof rows)[number]) => {
			const shape = row.shape
			const on = selected.has(shape.id)
			// up the row's parents, not across the selection: 500 layers chosen stay one walk per row
			const inside = !on && ancestorsOf(index, shape.id).some((a) => selected.has(a.id))
			// a container shown only to place a match reads quieter than the match
			const faded = shape.hidden === true || row.hiddenByParent || (searching && !row.match)
			const renaming = model.renaming?.id === shape.id
			const name = renaming
				? h.input
					.key("name")
					.style(s.input)
					.value(model.renaming!.name)
					.prop("autoFocus", true)
					.prop("selectTextOnFocus", true)
					.prop("returnKeyType", "done")
					.prop("accessibilityLabel", t(h, "layerTree.layerName"))
					.prop("testID", `layer-name-${shape.id}`)
					.on("input", ({ value }) => LayerTreeMessage.UpdatedName({ name: value }))
					.on("submit", LayerTreeMessage.FinishedRename())
					.on("blur", LayerTreeMessage.FinishedRename())
				: h.text.style({ ...s.name, ...(row.depth === 0 && shape.kind === "frame" ? s.frameName : {}), ...(faded ? s.faded : {}) }).prop("numberOfLines", 1).children(shape.name)
			// the row's open toggle and its actions sit beside its own press, not inside it
			return h.view
				.key(shape.id)
				.style({ ...s.row, paddingStart: theme.space.xs + row.depth * theme.space.lg, ...(on ? s.selected : inside ? { backgroundColor: theme.color.hover } : {}) })
				.children(
					row.hasChildren
						? Pressable(h, { onPress: LayerTreeMessage.ClickedToggle({ id: shape.id }), props: { ...pressFeedback(s.pressed) } })
							.key("toggle")
							.style({ ...s.button, transform: [{ rotate: row.open ? "90deg" : "0deg" }] })
							.prop("role", "button")
							.prop("accessibilityLabel", row.open ? t(h, "layerTree.closeName", { name: shape.name }) : t(h, "layerTree.openName", { name: shape.name }))
							.children(PathIcon(h, chevron, { size: 14, color: theme.color.faint }))
						: h.view.key("toggle").style(s.spacer),
					Pressable(h, { onPress: LayerTreeMessage.ClickedRow({ id: shape.id, shift: false, mod: false }), onLongPress: LayerTreeMessage.LongPressedRow({ id: shape.id }), props: { ...pressFeedback(s.pressed) } })
						.key("open")
						.style(s.open)
						.prop("role", "button")
						.prop("accessibilityLabel", shape.name)
						.prop("accessibilityState", a11yState({ selected: on }))
						.prop("testID", `layer-${shape.id}`)
						.children(PathIcon(h, kindIcons[iconOf(shape)], { size: 16, color: theme.color.muted }), name),
					editable && !renaming && on && button("forward", shape.id, t(h, "layerTree.forwardName", { name: shape.name }), up, LayerTreeMessage.PressedMove({ id: shape.id, toward: "front" })),
					editable && !renaming && on && button("back", shape.id, t(h, "layerTree.backName", { name: shape.name }), down, LayerTreeMessage.PressedMove({ id: shape.id, toward: "back" })),
					editable && !renaming && button("lock", shape.id, shape.locked === true ? t(h, "layerTree.unlockName", { name: shape.name }) : t(h, "layerTree.lockName", { name: shape.name }), shape.locked === true ? lock : unlock, LayerTreeMessage.ClickedLock({ id: shape.id }), shape.locked === true),
					editable && !renaming && button("hide", shape.id, shape.hidden === true ? t(h, "layerTree.showName", { name: shape.name }) : t(h, "layerTree.hideName", { name: shape.name }), shape.hidden === true ? eyeOff : eye, LayerTreeMessage.ClickedHide({ id: shape.id }), shape.hidden === true),
				)
		}
		const keys = rows.map((row) => row.shape.id)
		const picked = props.selection.length === 1 && keys.includes(props.selection[0]!) ? props.selection[0]! : null
		const sized = { keys, itemSize: theme.density.control, initialCount: 20, overscan: 8 }
		return h.view.children(search, VirtualList(h, {
			key: "layers",
			props: picked === null ? sized : { ...sized, scrollTo: { target: { _tag: "Key", key: picked }, align: "center" } },
			view: (list) =>
				list.list(h.scroll.style(s.list).prop("role", "list").prop("accessibilityLabel", props.label).prop("nestedScrollEnabled", true).keyboardShouldPersistTaps("handled"))
					.children(list.items.map((at) => list.item({ element: draw(rows[at]!), index: at }))),
		}))
	},
})
