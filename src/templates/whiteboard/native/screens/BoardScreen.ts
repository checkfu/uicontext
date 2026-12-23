import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Share } from "@effect/ui-native/kit/Share"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { answerCanvas, CanvasState, canvasState, redoCanvas, undoCanvas } from "../../../../canvas/Editor.ts"
import { canvasMenuEntries, canvasMenuPick, canvasMenuTitle } from "../../../../canvas/CanvasMenu.ts"
import { canRedo, canUndo } from "../../../../canvas/History.ts"
import { sceneToSvg, svgFileUrl } from "../../../../canvas/Export.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../../native/ContextMenu.ts"
import { boundsOf, indexScene, isConnector, kindName, type SceneIndex, Shape } from "../../../../canvas/Scene.ts"
import { boardTools } from "../../../../canvas/tools.ts"
import { CanvasTool, CanvasViewportEvents } from "../../../../canvas/Viewport.core.ts"
import { accepted, Outcome, pending } from "../../../../domain/Outcome.ts"
import { a11yState } from "../../../../native/AccessibilityState.ts"
import { Button } from "../../../../native/Button.ts"
import { CanvasViewport, zoomBarInsets } from "../../../../native/canvas/Viewport.ts"
import { lostWords } from "../../../../native/canvas/LostWords.ts"
import { Toolbar } from "../../../../native/canvas/Toolbar.ts"
import { Comments } from "../../../../native/Comments.ts"
import { DescriptionList } from "../../../../native/DescriptionList.ts"
import { Icon, PathIcon } from "../../../../native/Icon.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { layoutOf, layoutSource } from "../../../../native/Layout.ts"
import { applyPick, backgroundColors, boardStyle, type StylePick, stickyColors, strokeColors } from "../../components/style.ts"
import { type Board, BoardThread } from "../../domain/Board.ts"
import { GetBoard } from "../../queries/GetBoard.ts"
import { ReloadBoards } from "../../queries/ReloadBoards.ts"
import { SaveShapes, SaveThreads } from "../commands.ts"

// A board on a phone or a tablet: the browser's canvas with a finger. Draw with the pen, add notes,
// shapes, arrows and text, tap a shape to select it, drag it to move it, pull a corner to resize it;
// drag empty board to look around. Edits save as they settle. Inspect recolors the selected shape and
// shows its details; Comments shows the threads on it, or on the board, and adds to them. Export
// shares the selection, or the board, as an SVG file.

const BoardMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	/** what the canvas asked for, with the board as loaded for a first edit */
	Answered: { event: CanvasViewportEvents, base: Schema.Array(Shape) },
	PressedUndo: {},
	PressedRedo: {},
	PressedThread: { id: Schema.String },
	PressedInspect: {},
	PressedComments: {},
	ClosedSheet: {},
	SavedShapes: {},
	RequestedPost: { request: Schema.String, thread: Schema.NullOr(Schema.String), body: Schema.String },
	Saved: { request: Schema.String },
	/** the long-press menu opened or closed */
	ChangedMenu: { menu: ContextMenuState },
	/** share the selection, or the whole board, as an SVG file */
	PressedExport: {},
})
type BoardMessage = typeof BoardMessage.Type

const BoardProps = Schema.Struct({ id: Schema.String, now: Schema.String })

const BoardModel = Schema.Struct({
	/** the board as drawn here; null until the first edit, when the loaded board is the truth */
	canvas: Schema.NullOr(CanvasState),
	tool: CanvasTool,
	asks: Schema.Number,
	sheet: Schema.NullOr(Schema.Literals(["inspect", "comments"])),
	/** the threads as the reader changed them, until the board comes back with them */
	threads: Schema.NullOr(Schema.Array(BoardThread)),
	outcomes: Schema.Array(Outcome),
	menu: ContextMenuState,
})
type BoardModel = typeof BoardModel.Type

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	canvas: { flex: 1 },
	end: { flexDirection: "row", alignItems: "center", gap: t.space.xxs },
	inspect: { gap: t.space.lg },
	colors: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	swatches: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	swatch: { width: 36, height: 36, borderRadius: t.corner.pill, borderWidth: t.stroke.hairline, borderColor: t.color.lineStrong },
	swatchOn: { borderWidth: 3, borderColor: t.color.info },
} as const))

// the phone's tools: the browser's, less the laser, which points for people watching a screen
const tools = boardTools.filter((group) => group.id !== "laser")

const UNDO = "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"
const REDO = "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3"

const stateOf = (model: BoardModel, base: ReadonlyArray<Shape>): CanvasState => model.canvas ?? canvasState(base)

/** Saves the board's shapes as they now are; a failed save leaves the edit here, to go with the next. */
const save = (id: string, shapes: ReadonlyArray<Shape>) =>
	SaveShapes.make({ id, shapes }).pipe(Command.match({ onSuccess: () => BoardMessage.SavedShapes(), onFailure: () => BoardMessage.SavedShapes() }))

/** A paint's color as written, for the inspector and for picking text that reads on it. */
const hexOf = (paints: Shape["fills"]): string | null => (paints ?? []).filter((x) => x.visible !== false).at(-1)?.color ?? null

/** What the inspector lists for a shape: its kind, name, words, place, size and colors. */
export const shapeFacts = (index: SceneIndex, s: Shape): ReadonlyArray<{ readonly term: string; readonly value: string }> => {
	const b = boundsOf(index, s)
	const round = (n: number) => String(Math.round(n))
	const fill = hexOf(s.fills)
	const stroke = hexOf(s.strokes)
	const ends = isConnector(s)
		? [s.from?.shape, s.to?.shape].map((id) => (id === undefined ? "Nothing" : (index.byId.get(id)?.name ?? id)))
		: undefined
	return [
		{ term: "Kind", value: kindName(s.kind) },
		{ term: "Name", value: s.name },
		...(s.text === undefined || s.text === "" ? [] : [{ term: "Text", value: s.text }]),
		...(ends === undefined ? [] : [{ term: "From", value: ends[0]! }, { term: "To", value: ends[1]! }]),
		{ term: "Position", value: `${round(b.x)}, ${round(b.y)}` },
		{ term: "Size", value: `${round(b.w)} × ${round(b.h)}` },
		...((s.rotation ?? 0) === 0 ? [] : [{ term: "Rotation", value: `${round(s.rotation!)}°` }]),
		...(fill === null ? [] : [{ term: "Fill", value: fill }]),
		...(stroke === null ? [] : [{ term: "Stroke", value: stroke }]),
	]
}

const shapeLabel = (s: Shape) => (s.text !== undefined && s.text !== "" ? `${kindName(s.kind)}: ${s.text}` : s.name)

export const BoardScreen = Native.component({
	name: "BoardScreen",
	props: BoardProps,
	model: BoardModel,
	message: BoardMessage,
	reads: { theme: themeSource, layout: layoutSource },
	queries: { board: { query: GetBoard, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({ canvas: null, tool: "select", asks: 0, sheet: null, threads: null, outcomes: [], menu: contextMenuClosed }),
	update: {
		PressedRetry: ($) => $.run(ReloadBoards.make()),
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		PressedExport: ($) => {
			const board = boardOf($)
			if (board === undefined) return $.model
			const state = stateOf($.model, board.shapes)
			const out = sceneToSvg(state.shapes, { sketch: board.sketch, background: "#FFFFFF" }, state.selection.length === 0 ? undefined : state.selection)
			return out === null ? $.model : $.run(Share.make({ url: svgFileUrl(out.svg), subject: `${board.name}.svg` }).pipe(Command.asNoop))
		},
		Answered: ($, { event, base }) => {
			if (event._tag === "LostDraft") return $.run(lostWords(event.text))
			const before = stateOf($.model, base)
			const after = answerCanvas(before, event, `m-${$.model.asks}`)
			// a pick in the menu arrives as what its shortcut asks for, and closes it
			const step = $.evolve({ canvas: after, tool: event._tag === "RequestedTool" ? event.tool : $.model.tool, asks: (n) => n + 1, menu: contextMenuClosed })
			return after.shapes === before.shapes ? step : step.run(save($.props.id, after.shapes))
		},
		PressedUndo: ($) => {
			if ($.model.canvas === null) return $.model
			const canvas = undoCanvas($.model.canvas)
			return $.evolve({ canvas }).run(save($.props.id, canvas.shapes))
		},
		PressedRedo: ($) => {
			if ($.model.canvas === null) return $.model
			const canvas = redoCanvas($.model.canvas)
			return $.evolve({ canvas }).run(save($.props.id, canvas.shapes))
		},
		PressedThread: ($, { id }) => {
			const board = boardOf($)
			const thread = threadsOf($.model, board).find((t) => t.id === id)
			const shapes = stateOf($.model, board?.shapes ?? []).shapes
			const selection = thread?.shape === null || thread?.shape === undefined ? [] : [thread.shape]
			return $.evolve({ canvas: { ...stateOf($.model, shapes), selection }, sheet: "comments" })
		},
		PressedInspect: ($) => $.evolve({ sheet: "inspect" }),
		PressedComments: ($) => $.evolve({ sheet: "comments" }),
		ClosedSheet: ($) => $.evolve({ sheet: null }),
		SavedShapes: ($) => $.model,
		RequestedPost: ($, { request, thread, body }) => {
			const board = boardOf($)
			if (board === undefined) return $.model
			const comment = { id: `c-${request}`, actor: { id: board.me.id, name: board.me.name, kind: board.me.kind }, body, at: $.props.now, mine: true }
			const threads = threadsOf($.model, board)
			const state = stateOf($.model, board.shapes)
			const shape = state.selection.length === 1 ? state.shapes.find((s) => s.id === state.selection[0]) : undefined
			const next: ReadonlyArray<BoardThread> = thread === null
				? [...threads, { id: `t-${request}`, x: shape === undefined ? 0 : shape.x + shape.w, y: shape === undefined ? 0 : shape.y, shape: shape?.id ?? null, comments: [comment] }]
				: threads.map((t) => (t.id === thread ? { ...t, comments: [...t.comments, comment] } : t))
			return $.evolve({ threads: next, outcomes: (o) => [...o.slice(-20), pending(request)] }).run(
				SaveThreads.make({ id: board.id, threads: next }).pipe(Command.match({ onSuccess: () => BoardMessage.Saved({ request }), onFailure: () => BoardMessage.Saved({ request }) })),
			)
		},
		Saved: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.board
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the board", fill: true, retry: BoardMessage.PressedRetry(), copy: { BoardNotFound: { sentence: "This board is gone.", nextStep: "It may have been deleted." } }, ready: () => null }),
			)
		}
		const board = result.value
		const state = stateOf(model, board.shapes)
		const index = indexScene(state.shapes)
		const threads = threadsOf(model, board)
		const selected = state.selection.length === 1 ? index.byId.get(state.selection[0]!) : undefined
		const open = threads.filter((t) => t.resolved !== true)
		const answer = (event: CanvasViewportEvents): BoardMessage | undefined => {
			switch (event._tag) {
				case "RequestedOpenPin":
					return BoardMessage.PressedThread({ id: event.id })
				case "RequestedMenu":
					return BoardMessage.ChangedMenu({ menu: { open: true, target: event.target, submenu: null } })
				case "RequestedMoveCamera":
				case "MovedPointer":
				case "LeftPointer":
				case "RequestedComment":
				case "RequestedLink":
				case "RequestedCopy":
				case "RequestedCut":
				case "RequestedPaste":
					return undefined
				default:
					return BoardMessage.Answered({ event, base: board.shapes })
			}
		}
		const canvas = h.view.style(s.canvas).children(CanvasViewport(h, {
			key: `board:${board.id}`,
			props: {
				label: `${board.name}, ${state.shapes.length} shapes`,
				insets: zoomBarInsets(theme),
				shapes: state.shapes,
				selection: state.selection,
				tool: model.tool,
				sketch: board.sketch,
				drawStyle: boardStyle,
				pins: open.map((t) => ({ id: t.id, x: t.x, y: t.y, author: t.comments[0]?.actor.name ?? "", count: t.comments.length, preview: t.comments[0]?.body ?? "" })),
				idPrefix: `${board.id}-n`,
			},
			onEmit: answer,
		}))
		const onSelected = selected === undefined ? open : threads.filter((t) => t.shape === selected.id)
		const toolbar = Toolbar(h, {
			tool: model.tool,
			groups: tools,
			onToolChange: (tool) => BoardMessage.Answered({ event: CanvasViewportEvents.RequestedTool({ tool }), base: board.shapes }),
			end: h.view.style(s.end).children(
				Button(h, { label: "Undo", iconOnly: true, emphasis: "ghost", icon: PathIcon(h, UNDO, 18), disabled: !canUndo(state.history), onPress: BoardMessage.PressedUndo() }),
				Button(h, { label: "Redo", iconOnly: true, emphasis: "ghost", icon: PathIcon(h, REDO, 18), disabled: !canRedo(state.history), onPress: BoardMessage.PressedRedo() }),
				Button(h, { label: "Export as SVG", iconOnly: true, emphasis: "ghost", icon: Icon(h, "download", 18), disabled: state.shapes.length === 0, onPress: BoardMessage.PressedExport() }),
			),
			// the selection's actions and the comments stay in reach however far the tools scroll
			pinned: h.view.style(s.end).children(
				selected === undefined ? null : Button(h, { label: "Inspect", emphasis: "ghost", size: "sm", onPress: BoardMessage.PressedInspect() }),
				selected === undefined ? null : Button(h, { label: "Delete", iconOnly: true, emphasis: "ghost", icon: Icon(h, "trash", 16), onPress: BoardMessage.Answered({ event: CanvasViewportEvents.RequestedCommand({ command: "delete" }), base: board.shapes }) }),
				// the open count beside the icon, read out in full
				open.length === 0
					? Button(h, { label: "Comments", iconOnly: true, icon: Icon(h, "chat"), emphasis: "ghost", onPress: BoardMessage.PressedComments() })
					: Button(h, { label: String(open.length), icon: Icon(h, "chat"), emphasis: "ghost", size: "sm", onPress: BoardMessage.PressedComments() }).prop("accessibilityLabel", `Comments, ${open.length} open`),
			),
		})
		// on a tablet the details and comments come in from the side, leaving the board in view
		const side = layoutOf(h).size === "compact" ? "bottom" : "end"
		// the colors the board's style panel offers, for the selected shape: a note's paper, or a shape's line and fill
		const pick = (p: StylePick) => BoardMessage.Answered({ event: CanvasViewportEvents.RequestedChange({ changes: applyPick(boardStyle, state.shapes, state.selection, p).changes }), base: board.shapes })
		const colorRow = (title: string, colors: ReadonlyArray<{ readonly name: string; readonly color: string }>, current: string | null, toPick: (color: string) => StylePick) =>
			h.view.key(title).style(s.colors).children(
				h.text.style(s.heading).prop("role", "heading").children(title),
				h.view.style(s.swatches).prop("role", "radiogroup").prop("accessibilityLabel", title).children(...colors.map((c) => {
					const on = current?.toUpperCase() === c.color.toUpperCase()
					return Pressable(h, { onPress: pick(toPick(c.color)) })
						.key(c.color)
						.style({ ...s.swatch, backgroundColor: c.color, ...(on ? s.swatchOn : {}) })
						.prop("role", "radio")
						.prop("accessibilityLabel", c.name)
						.prop("accessibilityState", a11yState({ checked: on }))
				})),
			)
		const colorRows = selected === undefined ? [] : selected.kind === "sticky"
			? [colorRow("Note color", stickyColors, hexOf(selected.fills), (color) => ({ _tag: "sticky", color }))]
			: selected.kind === "frame" || selected.kind === "image" ? [] : [
				colorRow(selected.kind === "text" ? "Color" : "Stroke", strokeColors, hexOf(selected.kind === "text" ? selected.fills : selected.strokes), (color) => ({ _tag: "stroke", color })),
				...(isConnector(selected) || selected.kind === "draw" || selected.kind === "text" ? [] : [colorRow("Background", backgroundColors, hexOf(selected.fills), (color) => ({ _tag: "background", color }))]),
			]
		const sheet = model.sheet === "inspect" && selected !== undefined
			? Sheet(h, {
				key: "inspect",
				open: true,
				side,
				title: selected.name,
				onOpenChange: (o) => (o ? undefined : BoardMessage.ClosedSheet()),
				children: h.view.style(s.inspect).children(...colorRows, DescriptionList(h, { label: "Details", items: shapeFacts(index, selected) })),
			})
			: model.sheet === "comments"
				? Sheet(h, {
					key: "comments",
					open: true,
					side,
					size: side === "end" ? "md" : "lg",
					title: selected === undefined ? "Comments" : `Comments on ${selected.name}`,
					onOpenChange: (o) => (o ? undefined : BoardMessage.ClosedSheet()),
					children: h.scroll.keyboardShouldPersistTaps("handled").children(
						Comments(h, {
							key: `comments:${selected?.id ?? "board"}`,
							props: {
								label: selected === undefined ? `Comments on ${board.name}` : `Comments on ${selected.name}`,
								threads: onSelected,
								me: { id: board.me.id, name: board.me.name, kind: board.me.kind },
								mentionables: board.members.map((m) => ({ id: m.id, name: m.name, kind: m.kind })),
								outcomes: model.outcomes,
								now: h.props.now,
								empty: selected === undefined ? "No comments on this board yet." : "No comments on this shape yet.",
								...(selected === undefined ? {} : { quote: shapeLabel(selected) }),
							},
							onEmit: {
								RequestedPost: (e) => BoardMessage.RequestedPost({ request: e.request, thread: e.thread, body: e.body }),
								RequestedEdit: () => undefined,
								RequestedDelete: () => undefined,
								RequestedReaction: () => undefined,
								RequestedResolve: () => undefined,
								RequestedStop: () => undefined,
								RequestedAction: () => undefined,
							},
						}),
					),
				})
				: null
		const chosen = state.selection.flatMap((id) => { const x = index.byId.get(id); return x === undefined ? [] : [x] })
		const menu = ContextMenu(h, {
			key: "canvas-menu",
			state: model.menu,
			title: canvasMenuTitle(chosen, board.name),
			onStateChange: (menu) => BoardMessage.ChangedMenu({ menu }),
			entries: canvasMenuEntries({ selection: chosen, empty: state.shapes.length === 0 }),
			onSelect: (event) => {
				const pick = event._tag === "RequestedPick" ? canvasMenuPick(event.value) : undefined
				if (pick?._tag === "Command") return BoardMessage.Answered({ event: CanvasViewportEvents.RequestedCommand({ command: pick.command }), base: board.shapes })
				if (pick?._tag === "SelectAll") return BoardMessage.Answered({ event: CanvasViewportEvents.RequestedSelect({ ids: state.shapes.filter((x) => (x.parent ?? null) === null).map((x) => x.id) }), base: board.shapes })
				return BoardMessage.ChangedMenu({ menu: contextMenuClosed })
			},
			view: () => h.view,
		})
		return h.view.style(s.screen).children(canvas, toolbar, sheet, menu)
	},
})

const boardOf = ($: { readonly queries: { readonly board: AsyncResult.AsyncResult<Board, unknown> } }): Board | undefined =>
	AsyncResult.isSuccess($.queries.board) ? $.queries.board.value : undefined

const threadsOf = (model: BoardModel, board: Board | undefined): ReadonlyArray<BoardThread> => model.threads ?? board?.threads ?? []
