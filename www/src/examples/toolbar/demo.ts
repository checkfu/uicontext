import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { designTools, Toolbar } from "../../../../src/canvas/Toolbar.ts"
import { CanvasMode, CanvasTool } from "../../../../src/canvas/Viewport.core.ts"

const Message = UiSchema.TaggedEnum({ PickedTool: { tool: CanvasTool }, PickedMode: { mode: CanvasMode } })

// Shapes share one slot: the arrow beside it opens the rest, and the slot keeps the last one used.
export const EditorTools = Html.component({
	name: "EditorTools",
	model: Schema.Struct({ tool: CanvasTool, mode: CanvasMode, shown: Schema.Record(Schema.String, CanvasTool) }),
	message: Message,
}).make({
	init: () => ({ tool: "select" as const, mode: "design" as const, shown: {} }),
	update: {
		PickedTool: ($, { tool }) => {
			const group = designTools.find((g) => g.tools.some((t) => t.tool === tool))
			return $.evolve({ tool, shown: (s) => (group === undefined ? s : { ...s, [group.id]: tool }) })
		},
		PickedMode: ($, { mode }) => $.evolve({ mode }),
	},
	view: (h, m) =>
		Toolbar(h, {
			tool: m.tool,
			groups: designTools,
			shown: m.shown,
			onToolChange: (tool) => Message.PickedTool({ tool }),
			mode: { value: m.mode, options: ["design", "prototype", "inspect"], onChange: (mode) => Message.PickedMode({ mode }) },
		}),
})

export const example = { title: "A design editor's tools", description: "Move, frame, shapes, pencil, text and comment, with the mode switch." }
