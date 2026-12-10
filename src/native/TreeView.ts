import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { labels } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { treeViewLabels } from "../locale/en/treeView.ts"
import { themeSource } from "../theme/key.ts"
import { pressRow, type TreeRow, TreeViewEvents, TreeViewProps, visibleRows } from "../TreeView.core.ts"
import { GlyphView } from "./Glyph.ts"
import { PathIcon } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { TreeNode, TreeViewEvents, TreeViewProps } from "../TreeView.core.ts"

const { t } = labels(treeViewLabels)

// Tree View on a phone: nested rows you open and close: a repository's folders, a drive, a
// catalog's categories. Rows are given flat, each naming its parent, as in the browser. A tap
// selects a row and opens or closes a folder; a folder whose children aren't loaded yet
// (`hasChildren`) asks for them and shows a loading row until they come. Past 50 rows the tree
// draws only what's on screen.
//
//   TreeView(h, { props: { label: "Files", nodes, expanded: model.open, selected: model.file },
//     onEmit: { RequestedExpanded: ({ expanded }) => Msg.Opened({ expanded }), RequestedSelect: ({ id }) => Msg.Picked({ id }) } })

const TreeViewMessage = UiSchema.TaggedEnum({ Pressed: { id: Schema.String } })

const FOLDER = "M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"
const FOLDER_OPEN = "M2 4.5V12a1 1 0 0 0 1 1h9.6a1 1 0 0 0 .95-.7L15 7.5H5.2a1 1 0 0 0-.95.7L2.5 13M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H12a1 1 0 0 1 1 1v1.5"
const FILE = "M4 2h5l3 3v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM9 2v3h3"
const CHEVRON = "M4.5 2.5L8 6l-3.5 3.5"

/** Each level steps in by the chevron's width, plus a little. */
const indent = (level: number) => 4 + (level - 1) * 20

const styles = themed((t) => ({
	tree: { flex: 1 },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row, paddingEnd: t.space.md, borderRadius: t.corner.control, borderCurve: "continuous" },
	selected: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	disabled: { opacity: t.state.disabled },
	chevron: { width: 16, height: 16, alignItems: "center", justifyContent: "center" },
	open: { transform: [{ rotate: "90deg" }] },
	label: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flexShrink: 1 },
	spacer: { flex: 1 },
	meta: { ...t.type.body, color: t.color.muted, fontVariant: ["tabular-nums"] },
	loading: { ...t.type.body, color: t.color.muted, minHeight: t.density.row, textAlignVertical: "center", paddingVertical: t.space.md },
	empty: { ...t.type.body, color: t.color.muted, paddingVertical: t.space.md, paddingHorizontal: t.space.sm },
} as const))

export const TreeView = Native.component({
	name: "TreeView",
	props: TreeViewProps,
	model: Schema.Null,
	message: TreeViewMessage,
	events: TreeViewEvents,
	reads: { locale: localeSource, theme: themeSource },
}).make({
	init: () => null,
	update: {
		Pressed: ($, { id }) => {
			const asks = pressRow($.props, id)
			return asks.length === 0 ? $.model : $.emit(...asks)
		},
	},
	view: (h) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const rows = visibleRows(props.nodes, props.expanded)
		if (rows.length === 0) return h.text.style(s.empty).children(t(h, "treeView.nothingHereYet"))

		const item = ({ node, level, open }: TreeRow) => {
			const selected = node.id === props.selected
			const disabled = node.disabled === true
			const ink = disabled ? theme.color.faint : theme.color.muted
			return Pressable(h, disabled ? {} : { onPress: TreeViewMessage.Pressed({ id: node.id }), props: { ...pressFeedback(s.pressed) } })
				.key(node.id)
				.style({ ...s.row, paddingStart: indent(level), ...(selected ? s.selected : {}), ...(disabled ? s.disabled : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", node.meta === undefined ? node.label : `${node.label}, ${node.meta}`)
				.prop("accessibilityState", a11yState({ selected, disabled, ...(open === null ? {} : { expanded: open }) }))
				.prop("testID", `tree-${node.id}`)
				.children(
					h.view.style({ ...s.chevron, ...(open === true ? s.open : {}) }).children(open !== null && PathIcon(h, CHEVRON, { viewBox: 12, size: 12, color: ink })),
					props.plain !== true &&
						(node.glyph !== undefined
							? h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, node.glyph))
							: PathIcon(h, open === null ? FILE : open ? FOLDER_OPEN : FOLDER, { viewBox: 16, size: 16, color: ink })),
					h.text.style(s.label).prop("numberOfLines", 1).children(node.label),
					h.view.style(s.spacer),
					node.meta !== undefined && h.text.style(s.meta).prop("importantForAccessibility", "no").children(node.meta),
				)
		}
		const loading = (row: TreeRow) =>
			h.text
				.key(`${row.node.id}:loading`)
				.style({ ...s.loading, paddingStart: indent(row.level + 1) + 24 })
				.prop("accessibilityLiveRegion", "polite")
				.children(t(h, "treeView.loading"))
		const drawn = (row: TreeRow) => (row.loading ? [item(row), loading(row)] : [item(row)])

		if (rows.length <= 50) return h.view.prop("accessibilityLabel", props.label).children(rows.flatMap(drawn))
		return VirtualList(h, {
			props: { keys: rows.map((r) => r.node.id), itemSize: theme.density.row },
			view: (list) =>
				list
					.list(h.scroll.style(s.tree).prop("accessibilityLabel", props.label))
					.children(list.items.map((index) => list.item({ element: h.view.key(rows[index]!.node.id).children(drawn(rows[index]!)), index }))),
		})
	},
})
