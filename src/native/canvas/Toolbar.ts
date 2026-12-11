import * as Animation from "@effect/ui-native/kit/Animation"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { type ToolbarGroup, toolIconPaths } from "../../canvas/tools.ts"
import type { CanvasMode, CanvasTool } from "../../canvas/Viewport.core.ts"
import { labels } from "../../locale/labels.ts"
import { toolbarLabels } from "../../locale/en/toolbar.ts"
import { EDGE_FADE, EdgeFade, fadingEdges, SideRow, type SideRowParts } from "../EdgeFade.ts"
import { PathIcon } from "../Icon.ts"
import { SegmentedControl } from "../SegmentedControl.ts"
import { themed, themeOf, pressFeedback } from "../Theme.ts"
import { a11yState } from "../AccessibilityState.ts"

const { t } = labels(toolbarLabels)

// A canvas's toolbar on a phone or a tablet: the browser's tools, groups and icons (../../canvas/tools.ts)
// as a row that scrolls sideways. A finger has no flyouts to aim at, so every tool of every group
// is its own button; the mode switch and the caller's controls (undo, redo) follow them. What must
// never scroll away (undo and redo, the selection's actions) is pinned at the end, outside the scrolling row.

export interface ToolbarOptions<M> {
	readonly tool: CanvasTool
	readonly groups: ReadonlyArray<ToolbarGroup>
	readonly onToolChange: (tool: CanvasTool) => M
	readonly mode?: {
		readonly value: CanvasMode
		readonly options: ReadonlyArray<CanvasMode>
		readonly onChange: (mode: CanvasMode) => M
	}
	/** controls after the tools: undo and redo */
	readonly end?: Native.NoTextInput<M> | undefined
	/** controls that stay in view at the bar's end while the tools scroll: undo and redo, the selection's actions */
	readonly pinned?: Native.NoTextInput<M> | undefined
}

const modeNames: Record<CanvasMode, string> = { design: "Design", prototype: "Prototype", inspect: "Inspect" }

const styles = themed((t) => ({
	bar: { flexDirection: "row", alignItems: "center", backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	scroll: { flex: 1 },
	rowBox: { flex: 1 },
	pinned: { flexDirection: "row", alignItems: "center", gap: t.space.xxs, paddingHorizontal: t.space.xs, borderStartWidth: t.stroke.hairline, borderColor: t.color.line },
	// the end pads past the fade, so the last control clears it once scrolled there
	row: { flexDirection: "row", alignItems: "center", gap: t.space.xxs, paddingStart: t.space.sm, paddingEnd: EDGE_FADE, paddingVertical: t.space.xs },
	tool: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	on: { backgroundColor: t.color.accent },
	pressed: { backgroundColor: t.color.hover },
	sep: { width: t.stroke.hairline, height: 24, marginHorizontal: t.space.xs, backgroundColor: t.color.line },
} as const))

export const Toolbar = <M>(h: Native.H<M>, options: ToolbarOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const tools = options.groups.flatMap((group) => group.tools)
	const name = h.id("toolbar-row")
	const bar = (side: SideRowParts) => {
		const row = side.row(h.scroll)
			.horizontal(true)
			.style(s.scroll)
			.contentContainerStyle(s.row)
			.prop("showsHorizontalScrollIndicator", false)
			// a tool cut at either edge fades, so the row reads as more to scroll: Android's own fade, iOS's drawn
			.prop("fadingEdgeLength", fadingEdges(side.left))
			.prop("scrollEventThrottle", 16)
			.prop("accessibilityLabel", t(h, "toolbar.tools"))
			.prop("role", "toolbar")
			.children(
				...tools.map((tool) => {
					const on = tool.tool === options.tool
					return Pressable(h, { onPress: options.onToolChange(tool.tool), props: { ...pressFeedback(on ? s.on : s.pressed) } })
						.key(tool.tool)
						.style({ ...s.tool, ...(on ? s.on : {}) })
						.prop("role", "button")
						.prop("accessibilityLabel", t(h, tool.label))
						.prop("accessibilityState", a11yState({ selected: on }))
						.prop("testID", `tool-${tool.tool}`)
						.children(PathIcon(h, toolIconPaths[tool.tool], { size: 20, color: on ? theme.color.accentFg : theme.color.fg }))
				}),
				options.mode !== undefined && h.view.style(s.sep),
				options.mode !== undefined && SegmentedControl(h, {
					key: "mode",
					label: t(h, "toolbar.mode"),
					size: "sm",
					value: options.mode.value,
					options: options.mode.options.map((m) => ({ value: m, label: modeNames[m] })),
					onChange: (value) => options.mode!.onChange(value as CanvasMode),
				}),
				options.end !== undefined && h.view.style(s.sep),
				options.end,
			)
		const { direction } = side
		return h.view.style({ ...s.bar, direction }).children(
			h.view.style(s.rowBox).children(
				Animation.source(row, name),
				EdgeFade(h, { os: theme.os, color: theme.color.panel, side: "start", scroll: name, direction, left: side.left }),
				EdgeFade(h, { os: theme.os, color: theme.color.panel, direction }),
			),
			options.pinned !== undefined && h.view.style(s.pinned).children(options.pinned))
	}
	return SideRow(h, { key: "tool-row", props: {}, view: bar }) as unknown as ReturnType<typeof bar>
}
