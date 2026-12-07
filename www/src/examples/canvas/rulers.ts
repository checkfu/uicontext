import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { answerCanvas, CanvasState, canvasState } from "../../../../src/canvas/Editor.ts"
import { RulerGuide } from "../../../../src/canvas/Rulers.ts"
import { CanvasTool, CanvasViewport, CanvasViewportEvents } from "../../../../src/canvas/Viewport.ts"
import { sx } from "../../../../src/Sx.ts"
import { habitScreens } from "../_shared/canvas.ts"
import { corner } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ stage: { blockSize: 480, inlineSize: "100%", borderRadius: corner.card, overflow: "hidden" } })

const toolOf = Schema.decodeUnknownSync(CanvasTool)

const Message = UiSchema.TaggedEnum({ RequestedCanvas: { event: CanvasViewportEvents } })

// Drag from a ruler to add a guide, drag a guide to move it, and drop it back on its ruler to
// delete it. Moving and resizing snap to guides. Keep them with the page so everyone sees them.
export const GuidedCanvas = Html.component({
	name: "GuidedCanvas",
	model: Schema.Struct({ canvas: CanvasState, guides: Schema.Array(RulerGuide) }),
	message: Message,
}).make({
	init: () => ({ canvas: canvasState(habitScreens), guides: [{ axis: "y", at: 120 }] }),
	update: {
		RequestedCanvas: ($, { event }) =>
			event._tag === "RequestedGuides" ? $.evolve({ guides: event.guides }) : $.evolve({ canvas: answerCanvas($.model.canvas, event, "g") }),
	},
	view: (h, { canvas, guides }) =>
		h.div.attrs(sx(styles.stage)).children(CanvasViewport(h, {
			props: { label: "Habit app — guides", shapes: canvas.shapes, selection: canvas.selection, tool: toolOf(canvas.tool), rulers: true, guides, agentId: "canvas-rulers" },
			onEmit: (event) => Message.RequestedCanvas({ event }),
		})),
})

export const example = { title: "Rulers and guides", description: "Rulers marked in the page's pixels, and guides dragged from them that shapes snap to.", order: 4, stage: "fill" }
