import { Schema } from "effect"
import { commit, type Edit, emptyHistory, redo, SceneHistory, undo } from "./History.ts"
import { type CanvasChange, CanvasCommand, create, descendantsOf, indexScene, runCommand, Shape, topmost } from "./Scene.ts"

// The state an app keeps for one canvas, and how it answers the viewport's requests. It's the
// smallest correct owner: apps with a server send the changes there first and commit when they're
// accepted; everything else is the same.
//
//   model: { canvas: CanvasState }
//   CanvasViewport(h, { props: { shapes: model.canvas.shapes, selection: model.canvas.selection, tool: model.canvas.tool, … },
//     onEmit: (event) => Msg.RequestedCanvas({ event }) })
//   RequestedCanvas: ($, { event }) => $.evolve({ canvas: (c) => answerCanvas(c, event, nonce) })

export const CanvasState = /* @__PURE__ */ Schema.Struct({
	shapes: Schema.Array(Shape),
	selection: Schema.Array(Schema.String),
	history: SceneHistory,
	tool: Schema.String,
	/** counts the shapes commands made, for their ids */
	made: Schema.Number,
})
export type CanvasState = typeof CanvasState.Type

export const canvasState = (shapes: ReadonlyArray<Shape>, tool = "select"): CanvasState =>
	({ shapes, selection: [], history: emptyHistory, tool, made: 0 })

const asEdit = (state: CanvasState): Edit => ({ shapes: state.shapes, selection: state.selection, history: state.history })
const fromEdit = (state: CanvasState, edit: Edit): CanvasState => ({ ...state, ...edit })

export const changeCanvas = (state: CanvasState, changes: ReadonlyArray<CanvasChange>, options: { readonly selection?: ReadonlyArray<string>; readonly group?: string } = {}) =>
	fromEdit(state, commit(asEdit(state), changes, options))

export const commandCanvas = (state: CanvasState, command: CanvasCommand, prefix: string): CanvasState => {
	const result = runCommand(state.shapes, state.selection, command, (n) => `${prefix}-${state.made + n}`)
	return { ...changeCanvas(state, result.changes, { selection: result.selection }), made: state.made + 64 }
}

/** What Mod+C kept: the copied shapes with their layers, and how many times they've been pasted. */
export const CanvasClipboard = /* @__PURE__ */ Schema.Struct({ shapes: Schema.Array(Shape), pastes: Schema.Number })
export type CanvasClipboard = typeof CanvasClipboard.Type

/** Copies the topmost of `ids` with everything inside them, in paint order. */
export const copyShapes = (shapes: ReadonlyArray<Shape>, ids: ReadonlyArray<string>): CanvasClipboard => {
	const index = indexScene(shapes)
	const keep = new Set(topmost(index, ids).flatMap((id) => [id, ...descendantsOf(index, id).map((s) => s.id)]))
	return { shapes: shapes.filter((s) => keep.has(s.id)), pastes: 0 }
}

/**
 * Pastes the clipboard as new shapes and selects them: into the parent they came from when it's
 * still there, offset 16 units per paste while the originals are in place (a cut pastes where it was).
 */
export const pasteCanvas = (state: CanvasState, clipboard: CanvasClipboard, prefix: string): { readonly canvas: CanvasState; readonly clipboard: CanvasClipboard } => {
	if (clipboard.shapes.length === 0) return { canvas: state, clipboard }
	const index = indexScene(state.shapes)
	const copied = new Set(clipboard.shapes.map((s) => s.id))
	const originals = clipboard.shapes.some((s) => index.byId.has(s.id))
	const offset = 16 * (clipboard.pastes + (originals ? 1 : 0))
	const ids = new Map(clipboard.shapes.map((s, n) => [s.id, `${prefix}-${state.made + n}`]))
	const end = (e: Shape["from"]) => e === undefined ? undefined : { ...e, x: e.x + offset, y: e.y + offset, ...(e.shape !== undefined && { shape: ids.get(e.shape) ?? e.shape }) }
	const shapes = clipboard.shapes.map((s): Shape => {
		const parent = s.parent ?? null
		const from = end(s.from), to = end(s.to)
		return {
			...s,
			id: ids.get(s.id)!,
			parent: parent !== null && copied.has(parent) ? ids.get(parent)! : parent !== null && index.byId.has(parent) ? parent : null,
			x: s.x + offset,
			y: s.y + offset,
			...(from !== undefined && { from }),
			...(to !== undefined && { to }),
		}
	})
	const roots = clipboard.shapes.filter((s) => !copied.has(s.parent ?? "")).map((s) => ids.get(s.id)!)
	return {
		canvas: { ...changeCanvas(state, [create(shapes)], { selection: roots }), made: state.made + shapes.length },
		clipboard: { ...clipboard, pastes: clipboard.pastes + 1 },
	}
}

/**
 * What a paste of `shapes` from the system clipboard pastes: the canvas's own clipboard when it holds
 * the same layers, so repeated pastes keep stepping, else those layers.
 */
export const clipboardWith = (clipboard: CanvasClipboard, shapes: ReadonlyArray<Shape> | undefined): CanvasClipboard =>
	shapes === undefined || (shapes.length === clipboard.shapes.length && shapes.every((s, i) => s.id === clipboard.shapes[i]!.id)) ? clipboard : { shapes, pastes: 0 }

export const undoCanvas = (state: CanvasState) => fromEdit(state, undo(asEdit(state)))
export const redoCanvas = (state: CanvasState) => fromEdit(state, redo(asEdit(state)))

/** The viewport's requests an app answers the usual way. */
export type CanvasRequest =
	| { readonly _tag: "RequestedSelect"; readonly ids: ReadonlyArray<string> }
	| { readonly _tag: "RequestedChange"; readonly changes: ReadonlyArray<CanvasChange>; readonly group?: string | undefined }
	| { readonly _tag: "RequestedCommand"; readonly command: CanvasCommand }
	| { readonly _tag: "RequestedTool"; readonly tool: string }
	| { readonly _tag: "RequestedUndo" }
	| { readonly _tag: "RequestedRedo" }

/** Answers one request: selection, changes, commands, the tool, undo and redo. Others leave it as is. */
export const answerCanvas = (state: CanvasState, event: { readonly _tag: string }, prefix: string): CanvasState => {
	const e = event as CanvasRequest
	switch (e._tag) {
		case "RequestedSelect":
			return { ...state, selection: e.ids }
		case "RequestedChange":
			return changeCanvas(state, e.changes, e.group === undefined ? {} : { group: e.group })
		case "RequestedCommand":
			return commandCanvas(state, e.command, prefix)
		case "RequestedTool":
			return { ...state, tool: e.tool }
		case "RequestedUndo":
			return undoCanvas(state)
		case "RequestedRedo":
			return redoCanvas(state)
		default:
			return state
	}
}

export { CanvasCommand }
