import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { type ToolbarGroup, Toolbar } from "../../../../src/canvas/Toolbar.ts"
import { CanvasMode, CanvasTool } from "../../../../src/canvas/Viewport.core.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// Every tool at a phone's width, so the bar scrolls: a group of six shapes, tools with no shortcut,
// all three modes and undo, redo and zoom at the end. Below, a bar of one tool, and a tool in use
// that no group holds, so nothing is pressed.
const styles = stylex.create({
	stack: { display: "grid", justifyItems: "start", gap: space.xl },
	phone: { inlineSize: "min(100%, 320px)" },
})

const everyTool: ReadonlyArray<ToolbarGroup> = [
	{ id: "pointer", tools: [{ tool: "select", label: "toolbar.select", shortcut: "v" }, { tool: "hand", label: "toolbar.hand", shortcut: "h" }] },
	{ id: "frame", tools: [{ tool: "frame", label: "toolbar.frame", shortcut: "f" }] },
	{ id: "shape", tools: [
		{ tool: "rect", label: "toolbar.rectangle", shortcut: "r" }, { tool: "ellipse", label: "toolbar.ellipse", shortcut: "o" },
		{ tool: "line", label: "toolbar.line", shortcut: "l" }, { tool: "arrow", label: "toolbar.arrow", shortcut: "shift+l" },
		{ tool: "sticky", label: "toolbar.stickyNote" }, { tool: "text", label: "toolbar.text", shortcut: "t" },
	] },
	{ id: "pen", tools: [{ tool: "pen", label: "toolbar.pen", shortcut: "p" }, { tool: "highlighter", label: "toolbar.highlighter", shortcut: "shift+p" }, { tool: "eraser", label: "toolbar.eraser" }] },
	{ id: "comment", tools: [{ tool: "comment", label: "toolbar.comment", shortcut: "c" }] },
	{ id: "laser", tools: [{ tool: "laser", label: "toolbar.laserPointer" }] },
]

const oneTool: ReadonlyArray<ToolbarGroup> = [{ id: "pointer", tools: [{ tool: "select", label: "toolbar.select", shortcut: "v" }] }]

const Message = UiSchema.TaggedEnum({ PickedTool: { tool: CanvasTool }, PickedMode: { mode: CanvasMode } })

export const ToolbarWorstCase = Html.component({
	name: "ToolbarWorstCase",
	model: Schema.Struct({ tool: CanvasTool, mode: CanvasMode, shown: Schema.Record(Schema.String, CanvasTool) }),
	message: Message,
}).make({
	init: () => ({ tool: "eraser" as const, mode: "prototype" as const, shown: { shape: "sticky" as const } }),
	update: {
		PickedTool: ($, { tool }) => {
			const group = everyTool.find((g) => g.tools.some((t) => t.tool === tool))
			return $.evolve({ tool, shown: (s) => (group === undefined ? s : { ...s, [group.id]: tool }) })
		},
		PickedMode: ($, { mode }) => $.evolve({ mode }),
	},
	view: (h, m) =>
		h.div.attrs(sx(styles.stack)).children(
			h.div.key("every").attrs(sx(styles.phone)).children(Toolbar(h, {
				tool: m.tool,
				groups: everyTool,
				shown: m.shown,
				onToolChange: (tool) => Message.PickedTool({ tool }),
				mode: { value: m.mode, options: ["design", "prototype", "inspect"], onChange: (mode) => Message.PickedMode({ mode }) },
				end: [
					Button(h, { size: "sm", emphasis: "ghost" }).children("Undo"),
					Button(h, { size: "sm", emphasis: "ghost" }).children("Redo"),
					Button(h, { size: "sm", emphasis: "ghost" }).children("12,800%"),
				],
			})),
			h.div.key("one").children(Toolbar(h, { tool: "laser", groups: oneTool, onToolChange: (tool) => Message.PickedTool({ tool }) })),
		),
})

export const example = { title: "Worst case" }
