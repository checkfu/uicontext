import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Toolbar as KitToolbar } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { formatKeys, spokenKeys } from "../Kbd.ts"
import { Menu } from "../Menu.ts"
import { SegmentedControl } from "../SegmentedControl.ts"
import { type Style, sx } from "../Sx.ts"
import { color, corner, density, elevation, motion, space } from "../tokens.stylex.ts"
import type { CanvasMode, CanvasTool } from "./Viewport.ts"
import { labels, localeSource } from "../Locale.ts"
import { toolbarLabels } from "../locale/en/toolbar.ts"

const english = toolbarLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

// Toolbar: the floating toolbar of a canvas, at its top or bottom. Tools sit in groups; a group with
// more than one tool shows the one in use and a small arrow that opens the others, so shapes, pens
// and pointers each take one slot. Each tool names its shortcut in its tooltip and accessible name.
// An optional mode switch (design, prototype, inspect) and extra controls (undo, redo, a zoom) sit
// at the end. It's a toolbar: one Tab stop per control, and the tools are toggle buttons.
//
// The caller owns the tool and the mode; picking asks for them. Tool switches don't animate: they
// happen dozens of times an hour from the keyboard.

export interface ToolbarTool {
	readonly tool: CanvasTool
	readonly label: LabelKey
	/** "v", "shift+l" */
	readonly shortcut?: string
}

export interface ToolbarGroup {
	readonly id: string
	/** the first is shown until another in the group is used */
	readonly tools: ReadonlyArray<ToolbarTool>
}

const iconPaths: Record<CanvasTool, string> = {
	select: "M5 3l14 8-6 1.5L10 19z",
	hand: "M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-6.5v-1a1.5 1.5 0 0 1 3 0V12m0-6.5a1.5 1.5 0 0 1 3 0V13m0-4.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-5-2.7L5 14.6a1.5 1.5 0 0 1 2.4-1.8L8 13.6",
	frame: "M8 3v18M16 3v18M3 8h18M3 16h18",
	rect: "M4 5h16v14H4z",
	ellipse: "M21 12a9 7 0 1 1-18 0 9 7 0 0 1 18 0Z",
	line: "M5 19 19 5",
	arrow: "M5 19 19 5m0 0h-8m8 0v8",
	text: "M5 6V4h14v2M12 4v16m-3 0h6",
	sticky: "M5 4h14v10l-6 6H5zM13 20v-6h6",
	pen: "M3 21c3-1 5-3 6-6l8-8a2.1 2.1 0 0 0-3-3l-8 8c-3 1-5 3-6 6zM14 4l3 3",
	highlighter: "m9 11-6 6v3h9l3-3m-6-6 7-7 6 6-7 7m-6-6 6 6",
	eraser: "M7 21h10M5 15l9.5-9.5a2.1 2.1 0 0 1 3 0l2 2a2.1 2.1 0 0 1 0 3L12 18H8z",
	comment: "M4 5h16v11H9l-5 4z",
	laser: "M12 12h.01M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1M5.6 18.4l2.1-2.1m8.6-8.6 2.1-2.1",
	diamond: "M12 3l9 9-9 9-9-9z",
	image: "M4 5h16v14H4zm0 11 5-5 4 4 3-3 4 4M15 9h.01",
}

/** A tool's 20px icon. */
export const ToolIcon = <M>(h: Html.H<M>, tool: CanvasTool) =>
	h.svg.attrs({ width: "20", height: "20", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })
		.children(h.path.attrs({ d: iconPaths[tool] }))

const styles = stylex.create({
	bar: {
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		maxWidth: "100%",
		padding: space.xs,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		overflowX: "auto",
		scrollbarWidth: "none",
		pointerEvents: "auto",
	},
	group: { display: "flex", alignItems: "center", flexShrink: 0 },
	tool: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		height: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		scale: { default: 1, ":active": 0.94 },
		transitionProperty: "scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	toolOn: {
		backgroundColor: { default: color.accent, "@media (hover: hover) and (pointer: fine)": { default: color.accent, ":hover": color.accent } },
		color: color.accentFg,
	},
	// on a touch screen the flyout is a whole target beside its tool, not tucked under it
	flyout: { marginInlineStart: { default: -4, "@media (pointer: coarse)": 0 }, width: { default: 16, "@media (pointer: coarse)": "auto" } },
	sep: { flexShrink: 0, width: 1, height: 20, marginInline: space.xs, backgroundColor: color.line },
	modes: { flexShrink: 0, marginInlineStart: space.xs },
})

export interface ToolbarOptions<M, E extends View.Input<M, unknown>> {
	readonly tool: CanvasTool
	readonly groups: ReadonlyArray<ToolbarGroup>
	readonly onToolChange: (tool: CanvasTool) => M
	/** the tool each group shows, by group id: the caller remembers the last one used */
	readonly shown?: Readonly<Record<string, CanvasTool>>
	readonly mode?: {
		readonly value: CanvasMode
		readonly options: ReadonlyArray<CanvasMode>
		readonly onChange: (mode: CanvasMode) => M
	}
	/** controls after the tools: undo and redo, a zoom */
	readonly end?: E
	readonly style?: Style
}

const modeNames: Record<CanvasMode, string> = { design: "Design", prototype: "Prototype", inspect: "Inspect" }

// The kit's toolbar: the tools are one Tab stop and the arrow keys move between them; each flyout,
// the mode switch and the end controls keep their own stops.
export const Toolbar = <M, E extends View.Input<M, unknown> = never>(h: Html.H<M>, options: ToolbarOptions<M, E>) =>
	KitToolbar(h, {
		key: "tools",
		props: { items: options.groups.map((group) => ({ value: group.id })) },
		view: (toolbar) => toolbar.root(h.div.attrs({ "aria-label": t(h, "toolbar.tools"), ...sx(styles.bar, options.style) })).children(
		options.groups.map((group) => {
			const active = group.tools.find((t) => t.tool === options.tool)
			const shownTool = active ?? group.tools.find((t) => t.tool === options.shown?.[group.id]) ?? group.tools[0]!
			const on = active !== undefined
			const shownLabel = t(h, shownTool.label)
			const name = shownTool.shortcut === undefined ? shownLabel : `${shownLabel} (${formatKeys(shownTool.shortcut)})`
			return h.div.key(group.id).attrs(sx(styles.group)).children(
				toolbar.button({ element: h.button, value: group.id }).attrs({
					"aria-pressed": on ? "true" : "false",
					"aria-label": shownTool.shortcut === undefined ? shownLabel : `${shownLabel}, ${spokenKeys(shownTool.shortcut)}`,
					title: name,
					"data-tool": shownTool.tool,
					...sx(styles.tool, on && styles.toolOn),
				}).on("click", options.onToolChange(shownTool.tool)).children(ToolIcon(h, shownTool.tool)),
				group.tools.length > 1 && h.span.attrs(sx(styles.flyout)).children(Menu(h, {
					key: `flyout-${group.id}`,
					props: {
						label: t(h, "toolbar.moreJoinTools", { join: group.tools.map((tool) => t(h, tool.label).toLowerCase()).slice(0, 3).join(", ") }),
						iconOnly: true,
						icon: "⌄",
						emphasis: "ghost",
						size: "xs",
						entries: group.tools.map((tool) => ({ _tag: "Item" as const, value: tool.tool, label: t(h, tool.label), ...(tool.shortcut !== undefined && { shortcut: tool.shortcut }) })),
					},
					onEmit: (event) => (event._tag === "RequestedPick" ? options.onToolChange(event.value as CanvasTool) : undefined),
				})),
			)
		}),
		options.mode !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.sep) }),
		options.mode !== undefined && h.div.attrs(sx(styles.modes)).children(SegmentedControl(h, {
			key: "mode",
			label: t(h, "toolbar.mode"),
			size: "sm",
			value: options.mode.value,
			options: options.mode.options.map((m) => ({ value: m, label: modeNames[m] })),
			onChange: (value) => options.mode!.onChange(value as CanvasMode),
		})),
		options.end !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.sep) }),
		options.end,
	),
	})

/** The usual tools of a design editor. */
export const designTools: ReadonlyArray<ToolbarGroup> = [
	{ id: "pointer", tools: [{ tool: "select", label: "toolbar.move", shortcut: "v" }, { tool: "hand", label: "toolbar.hand", shortcut: "h" }] },
	{ id: "frame", tools: [{ tool: "frame", label: "toolbar.frame", shortcut: "f" }] },
	{ id: "shape", tools: [{ tool: "rect", label: "toolbar.rectangle", shortcut: "r" }, { tool: "ellipse", label: "toolbar.ellipse", shortcut: "o" }, { tool: "line", label: "toolbar.line", shortcut: "l" }, { tool: "arrow", label: "toolbar.arrow", shortcut: "shift+l" }] },
	{ id: "pen", tools: [{ tool: "pen", label: "toolbar.pencil", shortcut: "p" }] },
	{ id: "text", tools: [{ tool: "text", label: "toolbar.text", shortcut: "t" }] },
	{ id: "comment", tools: [{ tool: "comment", label: "toolbar.comment", shortcut: "c" }] },
]

/** The usual tools of a whiteboard. */
export const boardTools: ReadonlyArray<ToolbarGroup> = [
	{ id: "pointer", tools: [{ tool: "select", label: "toolbar.select", shortcut: "v" }, { tool: "hand", label: "toolbar.hand", shortcut: "h" }] },
	{ id: "pen", tools: [{ tool: "pen", label: "toolbar.pen", shortcut: "p" }, { tool: "highlighter", label: "toolbar.highlighter", shortcut: "shift+p" }] },
	{ id: "eraser", tools: [{ tool: "eraser", label: "toolbar.eraser", shortcut: "e" }] },
	{ id: "sticky", tools: [{ tool: "sticky", label: "toolbar.stickyNote", shortcut: "s" }] },
	{ id: "shape", tools: [{ tool: "rect", label: "toolbar.rectangle", shortcut: "r" }, { tool: "ellipse", label: "toolbar.ellipse", shortcut: "o" }] },
	{ id: "connector", tools: [{ tool: "arrow", label: "toolbar.arrow", shortcut: "shift+l" }, { tool: "line", label: "toolbar.line", shortcut: "l" }] },
	{ id: "text", tools: [{ tool: "text", label: "toolbar.text", shortcut: "t" }] },
	{ id: "frame", tools: [{ tool: "frame", label: "toolbar.frame", shortcut: "f" }] },
	{ id: "laser", tools: [{ tool: "laser", label: "toolbar.laserPointer", shortcut: "k" }] },
]
