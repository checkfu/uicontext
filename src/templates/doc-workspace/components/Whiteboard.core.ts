import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { answerCanvas, CanvasState, canvasState, redoCanvas, undoCanvas } from "../../../canvas/Editor.ts"
import { Shape } from "../../../canvas/Scene.ts"
import { CanvasTool, CanvasViewportEvents, type DrawStyle } from "../../../canvas/Viewport.core.ts"
import { themeSource } from "../../../theme/key.ts"
import { EditPage } from "../writes.ts"

// A whiteboard page's canvas, for the browser and the phone: the page's shapes until the first edit,
// then the board as drawn here. Each edit that changes the shapes saves them to the page.

export const WhiteboardProps = /* @__PURE__ */ Schema.Struct({
	page: Schema.String,
	title: Schema.String,
	shapes: Schema.Array(Shape),
})

export const WhiteboardModel = /* @__PURE__ */ Schema.Struct({
	/** null until the first edit, when the page's shapes are the truth */
	canvas: Schema.NullOr(CanvasState),
	/** counts the canvas's requests, for the ids of the shapes they make */
	asks: Schema.Number,
})
export type WhiteboardModel = typeof WhiteboardModel.Type

export const WhiteboardMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedCanvas: { event: CanvasViewportEvents },
	PickedTool: { tool: CanvasTool },
	ClickedUndo: {},
	ClickedRedo: {},
})
export type WhiteboardMessage = typeof WhiteboardMessage.Type

/** What new shapes look like: a gray line that reads on a light board and a dark one, yellow notes. */
export const boardDrawStyle: DrawStyle = { stroke: "#868E96", fill: null, strokeWidth: 2, dash: "solid", fontSize: 18, sticky: "#FFEC99", route: "curved" }

/** The board as it stands: drawn here, or as the page has it. */
/** The tool the board shows: the state keeps it as text, so anything unknown is select. */
export const boardTool = (tool: string): CanvasTool => (Schema.is(CanvasTool)(tool) ? tool : "select")

export const boardState = (model: WhiteboardModel, shapes: ReadonlyArray<Shape>): CanvasState => model.canvas ?? canvasState(shapes)

/** What the canvas reads out: the page's title and how much is on it. */
export const boardLabel = (title: string, shapes: ReadonlyArray<Shape>) =>
	`${title || "Untitled"}, whiteboard, ${shapes.length === 1 ? "1 shape" : `${shapes.length} shapes`}`

const WhiteboardDefinition = /* @__PURE__ */ Component.define({
	name: "Whiteboard",
	props: WhiteboardProps,
	model: WhiteboardModel,
	message: WhiteboardMessage,
	// the phone draws with the theme its provider shares
	reads: { theme: themeSource },
})

export const WhiteboardLogic = /* @__PURE__ */ WhiteboardDefinition.logic({
	init: () => ({ canvas: null, asks: 0 }),
	update: ($, message) => {
		const before = boardState($.model, $.props.shapes)
		const save = (canvas: CanvasState) => {
			// the pointer moving, or the view panning, changes nothing here
			if (canvas === before) return $.model
			const step = $.evolve({ canvas, asks: (n) => n + 1 })
			return canvas.shapes === before.shapes ? step : step.run(EditPage.make({ id: $.props.page, patch: { board: canvas.shapes } }))
		}
		return WhiteboardMessage.match(message, {
			RequestedCanvas: ({ event }) => save(answerCanvas(before, event, `${$.props.page}-s${$.model.asks}`)),
			PickedTool: ({ tool }) => save({ ...before, tool }),
			ClickedUndo: () => save(undoCanvas(before)),
			ClickedRedo: () => save(redoCanvas(before)),
		})
	},
})
