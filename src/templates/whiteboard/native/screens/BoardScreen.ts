import { Pan } from "@effect/ui-native/kit/Pan"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { defaultInk, defaultSticky, inkOn, parseHex } from "../../../../canvas/Color.ts"
import { Camera, fitWidth, panBy, stepZoom, zoomAt, zoomLabel } from "../../../../canvas/Camera.ts"
import { type Box, boxFromPoints, union } from "../../../../canvas/Geometry.ts"
import { boundsOf, connectorEnds, connectorVia, indexScene, isConnector, isHidden, kindName, type SceneIndex, type Shape } from "../../../../canvas/Scene.ts"
import { headPath, inkOutline, inkSize, labelBox, routePath, shapePaths, sketchRoute, stickyHeight } from "../../../../canvas/Sketch.ts"
import { accepted, Outcome, pending } from "../../../../domain/Outcome.ts"
import { Button } from "../../../../native/Button.ts"
import { Comments } from "../../../../native/Comments.ts"
import { DescriptionList } from "../../../../native/DescriptionList.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Drawing, Icon, Shape as Path } from "../../../../native/Icon.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { type Theme, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { layoutOf, layoutSource } from "../../../../native/Layout.ts"
import { wrapText } from "../../components/exportSvg.ts"
import { type Board, BoardThread } from "../../domain/Board.ts"
import { GetBoard } from "../../queries/GetBoard.ts"
import { SaveThreads } from "../commands.ts"

// A board on a phone, to look at rather than draw on: drag to move around, the buttons to zoom, tap a
// shape to select it. Inspect shows the selected shape's details; Comments shows the threads on it,
// or on the board, and adds to them. The shapes draw from the same paths as the browser's canvas.

const BoardMessage = UiSchema.TaggedEnum({
	Measured: { w: Schema.Number, h: Schema.Number },
	StartedPan: {},
	MovedPan: { dx: Schema.Number, dy: Schema.Number },
	PressedZoom: { direction: Schema.Literals([1, -1]) },
	PressedFit: {},
	PressedShape: { id: Schema.String },
	PressedThread: { id: Schema.String },
	PressedInspect: {},
	PressedComments: {},
	ClosedSheet: {},
	RequestedPost: { request: Schema.String, thread: Schema.NullOr(Schema.String), body: Schema.String },
	Saved: { request: Schema.String },
})

const BoardModel = Schema.Struct({
	viewport: Schema.NullOr(Schema.Struct({ w: Schema.Number, h: Schema.Number })),
	/** null: fitted to the board */
	camera: Schema.NullOr(Camera),
	/** where the camera was when the drag began */
	base: Schema.NullOr(Camera),
	selected: Schema.NullOr(Schema.String),
	sheet: Schema.NullOr(Schema.Literals(["inspect", "comments"])),
	/** the threads as the reader changed them, until the board comes back with them */
	threads: Schema.NullOr(Schema.Array(BoardThread)),
	outcomes: Schema.Array(Outcome),
})
type BoardModel = typeof BoardModel.Type

// the board is paper: its colors were picked on white, so it stays light in dark mode too
const PAPER = "#FAFAF9"
// room around a shape's path for its stroke and a sketch's wobble
const PAD = 12

// the layer holds the board in world units from its top left, and the camera moves and scales it
const layerStyle: Native.ViewStyle = { position: "absolute", top: 0, left: 0, transformOrigin: [0, 0, 0] }

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	canvas: { flex: 1, overflow: "hidden", backgroundColor: PAPER },
	bar: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	zoom: { ...t.type.meta, minWidth: 48, textAlign: "center", color: t.color.muted, fontVariant: ["tabular-nums"] },
	spacer: { flex: 1 },
	note: { ...t.type.meta, color: t.color.muted, paddingBottom: t.space.md },
	loading: { padding: t.space.xl, gap: t.space.lg },
	pin: { position: "absolute", width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: t.color.accent, borderWidth: 2, borderColor: t.color.panel },
	pinText: { ...t.type.meta, color: t.color.accentFg, fontWeight: t.weight.semibold },
} as const))

/** Every visible shape's box, and the frame labels above frames. */
const boardBounds = (index: SceneIndex, shapes: ReadonlyArray<Shape>): Box =>
	union(shapes.filter((s) => !isHidden(index, s)).map((s) => {
		const b = boundsOf(index, s)
		return s.kind === "frame" ? { ...b, y: b.y - 24, h: b.h + 24 } : b
	})) ?? { x: 0, y: 0, w: 400, h: 400 }

/** A shape's top visible paint as a color React Native reads, or null. */
const paint = (paints: Shape["fills"]): string | null => {
	const p = (paints ?? []).filter((x) => x.visible !== false).at(-1)
	if (p === undefined) return null
	const c = parseHex(p.color)
	return c === null ? p.color : `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Math.round(c.a * (p.opacity ?? 1) * 1000) / 1000})`
}

/** A paint's color as written, for the inspector and for picking text that reads on it. */
const hexOf = (paints: Shape["fills"]): string | null => (paints ?? []).filter((x) => x.visible !== false).at(-1)?.color ?? null

const dashOf = (s: Shape, width: number) => (s.dash === "dashed" ? [width * 3, width * 2.5] : s.dash === "dotted" ? [0.1, width * 2.2] : undefined)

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

type H = Native.H<typeof BoardMessage.Type>

/** One shape, placed in the layer whose top left is the world point `o`. */
const drawShape = (h: H, theme: Theme, index: SceneIndex, s: Shape, o: { readonly x: number; readonly y: number }, sketch: boolean, selected: boolean) => {
	const width = s.strokeWidth ?? 2
	const ink = paint(s.strokes)
	const fill = paint(s.fills)
	const dash = dashOf(s, width)
	const ring = selected ? { borderWidth: 2, borderColor: theme.color.info, borderRadius: 4 } : {}
	const press = (box: Box, children: ReadonlyArray<Native.NoTextInput<typeof BoardMessage.Type> | null>, extra: Native.ViewStyle = {}) =>
		Pressable(h, { onPress: BoardMessage.PressedShape({ id: s.id }) })
			.key(s.id)
			.style({ position: "absolute", left: box.x - o.x, top: box.y - o.y, width: box.w, height: box.h, opacity: s.opacity ?? 1, ...extra })
			.prop("role", "button")
			.prop("accessibilityLabel", shapeLabel(s))
			.prop("accessibilityState", { selected })
			.prop("testID", `shape-${s.id}`)
			.children(...children.filter((c) => c !== null))
	const turn: Native.ViewStyle = (s.rotation ?? 0) === 0 ? {} : { transform: [{ rotate: `${s.rotation ?? 0}deg` }] }
	if (isConnector(s)) {
		const [a, b] = connectorEnds(index, s)
		const via = connectorVia(s)
		const path = routePath(a, b, s.route, via)
		const color = ink ?? defaultInk
		const heads = [headPath(s.startHead ?? "none", path.after, a, width), headPath(s.endHead ?? (s.kind === "arrow" ? "arrow" : "none"), path.before, b, width)].filter((x) => x.d !== "")
		const area = union([a, b, ...(via ?? [])].map((p) => boxFromPoints(p, p)))!
		const box = { x: area.x - PAD * 4, y: area.y - PAD * 4, w: area.w + PAD * 8, h: area.h + PAD * 8 }
		const text = s.text ?? ""
		const size = s.font?.size ?? 16
		const label = text === "" ? null : labelBox(text, size)
		// the line draws where it is, and only a small target at its middle takes a tap, so it never covers the shapes it joins
		const target = { x: path.mid.x - 22, y: path.mid.y - 22, w: 44, h: 44 }
		return [
			h.view.key(`${s.id}-line`).style({ position: "absolute", left: box.x - o.x, top: box.y - o.y, opacity: s.opacity ?? 1 }).prop("pointerEvents", "none").children(
				Drawing(h, { width: box.w, height: box.h, origin: { x: box.x, y: box.y } }, [
					Path(h, { key: "line", d: sketch ? sketchRoute(s.id, a, b, s.route, 1, via) : path.d, stroke: selected ? theme.color.info : color, strokeWidth: width, ...(dash === undefined ? {} : { dash }) }),
					...heads.map((head, i) => Path(h, { key: `head${i}`, d: head.d, stroke: color, strokeWidth: width, ...(head.filled ? { fill: color } : {}) })),
				]),
				label === null
					? null
					: h.view.style({ position: "absolute", left: path.mid.x - label.w / 2 - box.x, top: path.mid.y - label.h / 2 - box.y, width: label.w, height: label.h, backgroundColor: PAPER, borderRadius: 4, justifyContent: "center" }).children(
						h.text.style({ fontSize: size, lineHeight: size * 1.25, color, textAlign: "center" }).children(text),
					),
			),
			press(target, []),
		]
	}
	switch (s.kind) {
		case "frame":
			return [
				h.text.key(`${s.id}-name`).style({ position: "absolute", left: s.x - o.x, top: s.y - o.y - 20, fontSize: 13, color: "#6B6B73", fontWeight: "500" }).prop("numberOfLines", 1).children(s.name),
				press({ x: s.x, y: s.y, w: s.w, h: s.h }, [], { backgroundColor: fill ?? "transparent", borderWidth: selected ? 2 : 1, borderColor: selected ? theme.color.info : "#E4E4E7", borderRadius: s.radius ?? 0 }),
			]
		case "rect":
		case "ellipse":
		case "diamond": {
			const paths = shapePaths(s, sketch)
			const hatch = paths.hatch !== ""
			return [press({ x: s.x - PAD, y: s.y - PAD, w: s.w + PAD * 2, h: s.h + PAD * 2 }, [
				Drawing(h, { width: s.w + PAD * 2, height: s.h + PAD * 2, origin: { x: -PAD, y: -PAD } }, [
					fill === null ? null : Path(h, { key: "area", d: paths.area, fill, ...(hatch ? { fillOpacity: 0.3 } : {}) }),
					ink === null || width <= 0 ? null : Path(h, { key: "stroke", d: paths.stroke, stroke: ink, strokeWidth: width, ...(dash === undefined ? {} : { dash }) }),
				]),
				selected ? h.view.style({ position: "absolute", top: PAD - 4, left: PAD - 4, right: PAD - 4, bottom: PAD - 4, ...ring }) : null,
			], turn)]
		}
		case "text": {
			const size = s.font?.size ?? 16
			const align = s.font?.align ?? "left"
			return [press({ x: s.x, y: s.y, w: s.w, h: s.h }, [
				h.text.style({ fontSize: size, lineHeight: size * (s.font?.lineHeight ?? 1.3), color: fill ?? defaultInk, textAlign: align, fontWeight: (s.font?.weight ?? 400) >= 600 ? "600" : "400" }).children(wrapText(s.text ?? "", s.w, size).join("\n")),
			], { ...turn, ...ring })]
		}
		case "sticky": {
			const size = s.font?.size ?? 18
			const color = fill ?? defaultSticky
			const height = Math.max(s.h, stickyHeight(s, s.text ?? ""))
			return [press({ x: s.x, y: s.y, w: s.w, h: height }, [
				h.text.style({ fontSize: size, lineHeight: size * (s.font?.lineHeight ?? 1.35), color: inkOn(hexOf(s.fills) ?? defaultSticky), textAlign: "center" }).children(s.text ?? ""),
			], { ...turn, backgroundColor: color, borderRadius: 2, padding: 16, justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 2, ...ring })]
		}
		case "draw": {
			const color = ink ?? defaultInk
			const points = s.points ?? []
			const d = s.highlight === true ? points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(" ") : inkOutline(points, inkSize(width))
			const pad = width * 2 + PAD
			return [press({ x: s.x - pad, y: s.y - pad, w: s.w + pad * 2, h: s.h + pad * 2 }, [
				Drawing(h, { width: s.w + pad * 2, height: s.h + pad * 2, origin: { x: -pad, y: -pad } }, [
					s.highlight === true ? Path(h, { key: "ink", d, stroke: color, strokeWidth: width }) : Path(h, { key: "ink", d, fill: color }),
				]),
			], { ...turn, ...ring })]
		}
		case "image":
			// a picture isn't fetched on the canvas; its place and name show
			return [press({ x: s.x, y: s.y, w: s.w, h: s.h }, [], { ...turn, backgroundColor: "#E7E5E4", ...ring })]
		default:
			return []
	}
}

export const BoardScreen = Native.component({
	name: "BoardScreen",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: BoardModel,
	message: BoardMessage,
	reads: { theme: themeSource, layout: layoutSource },
	queries: { board: { query: GetBoard, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({ viewport: null, camera: null, base: null, selected: null, sheet: null, threads: null, outcomes: [] }),
	update: {
		Measured: ($, { w, h }) => $.evolve({ viewport: { w, h } }),
		StartedPan: ($) => $.evolve({ base: cameraOf($.model, boardOf($)) }),
		MovedPan: ($, { dx, dy }) => ($.model.base === null ? $.model : $.evolve({ camera: panBy($.model.base, dx, dy) })),
		PressedZoom: ($, { direction }) => {
			const camera = cameraOf($.model, boardOf($))
			const v = $.model.viewport
			if (camera === null || v === null) return $.model
			return $.evolve({ camera: zoomAt(camera, { x: v.w / 2, y: v.h / 2 }, stepZoom(camera.zoom, direction)) })
		},
		PressedFit: ($) => $.evolve({ camera: null }),
		PressedShape: ($, { id }) => $.evolve({ selected: $.model.selected === id ? null : id }),
		PressedThread: ($, { id }) => {
			const thread = threadsOf($.model, boardOf($)).find((t) => t.id === id)
			return $.evolve({ selected: thread?.shape ?? null, sheet: "comments" })
		},
		PressedInspect: ($) => $.evolve({ sheet: "inspect" }),
		PressedComments: ($) => $.evolve({ sheet: "comments" }),
		ClosedSheet: ($) => $.evolve({ sheet: null }),
		RequestedPost: ($, { request, thread, body }) => {
			const board = boardOf($)
			if (board === undefined) return $.model
			const comment = { id: `c-${request}`, actor: { id: board.me.id, name: board.me.name, kind: board.me.kind }, body, at: $.props.now, mine: true }
			const threads = threadsOf($.model, board)
			const shape = $.model.selected === null ? undefined : board.shapes.find((s) => s.id === $.model.selected)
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
		if (AsyncResult.isInitial(result)) return h.view.style(s.screen).children(h.view.style(s.loading).children(Skeleton(h, { shape: "rect", height: 320 })))
		if (!AsyncResult.isSuccess(result)) {
			const missing = Option.exists(AsyncResult.error(result), (e) => e._tag === "BoardNotFound")
			return h.view.style(s.screen).children(EmptyState(h, missing ? { title: "This board is gone", hint: "It may have been deleted." } : { title: "Couldn't load this board", hint: "Check your connection and go back." }))
		}
		const board = result.value
		const index = indexScene(board.shapes)
		const bounds = boardBounds(index, board.shapes)
		const camera = cameraOf(model, board)
		const threads = threadsOf(model, board)
		const selected = model.selected === null ? undefined : index.byId.get(model.selected)
		const shown = board.shapes.filter((x) => !isHidden(index, x) && x.kind !== "group")
		const layer = camera === null
			? null
			: h.view
				.style({ ...layerStyle, width: bounds.w, height: bounds.h, transform: [{ translateX: (bounds.x - camera.x) * camera.zoom }, { translateY: (bounds.y - camera.y) * camera.zoom }, { scale: camera.zoom }] })
				.prop("testID", "board-layer")
				.children(
					...shown.flatMap((shape) => drawShape(h, theme, index, shape, bounds, board.sketch, shape.id === model.selected)),
					...threads.filter((t) => t.resolved !== true).map((t) =>
						Pressable(h, { onPress: BoardMessage.PressedThread({ id: t.id }) })
							.key(`pin-${t.id}`)
							.style({ ...s.pin, left: t.x - bounds.x - 14, top: t.y - bounds.y - 14, transform: [{ scale: 1 / camera.zoom }] })
							.prop("role", "button")
							.prop("accessibilityLabel", `Comment from ${t.comments[0]?.actor.name ?? "someone"}`)
							.children(h.text.style(s.pinText).children(String(t.comments.length)))),
				)
		const canvas = Pan(h, { onStart: BoardMessage.StartedPan(), onMove: (g) => BoardMessage.MovedPan({ dx: g.dx, dy: g.dy }) })
			.style(s.canvas)
			.prop("accessibilityLabel", `${board.name}, ${shown.length} shapes`)
			.prop("testID", "board-canvas")
			.on("layout", ({ layout }: { readonly layout: { readonly width: number; readonly height: number } }) =>
				model.viewport?.w === layout.width && model.viewport.h === layout.height ? undefined : BoardMessage.Measured({ w: layout.width, h: layout.height }))
			.children(layer)
		const open = threads.filter((t) => t.resolved !== true)
		const onSelected = selected === undefined ? open : threads.filter((t) => t.shape === selected.id)
		const bar = h.view.style(s.bar).children(
			Button(h, { label: "Zoom out", iconOnly: true, emphasis: "ghost", icon: h.text.children("−"), onPress: BoardMessage.PressedZoom({ direction: -1 }) }),
			h.text.style(s.zoom).children(camera === null ? "" : zoomLabel(camera.zoom)),
			Button(h, { label: "Zoom in", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus"), onPress: BoardMessage.PressedZoom({ direction: 1 }) }),
			Button(h, { label: "Fit", emphasis: "ghost", onPress: BoardMessage.PressedFit() }),
			h.view.style(s.spacer),
			selected === undefined ? null : Button(h, { label: "Inspect", emphasis: "ghost", onPress: BoardMessage.PressedInspect() }),
			Button(h, { label: open.length === 0 ? "Comments" : `Comments ${open.length}`, icon: Icon(h, "chat"), emphasis: "ghost", onPress: BoardMessage.PressedComments() }),
		)
		// on a tablet the details and comments come in from the side, leaving the board in view
		const side = layoutOf(h).size === "compact" ? "bottom" : "end"
		const sheet = model.sheet === "inspect" && selected !== undefined
			? Sheet(h, {
				key: "inspect",
				open: true,
				side,
				title: selected.name,
				description: "View only. Edit this board in the browser.",
				onOpenChange: (o) => (o ? undefined : BoardMessage.ClosedSheet()),
				children: h.view.children(DescriptionList(h, { label: "Details", items: shapeFacts(index, selected) })),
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
							},
						}),
					),
				})
				: null
		return h.view.style(s.screen).children(canvas, bar, sheet)
	},
})

const boardOf = ($: { readonly queries: { readonly board: AsyncResult.AsyncResult<Board, unknown> } }): Board | undefined =>
	AsyncResult.isSuccess($.queries.board) ? $.queries.board.value : undefined

const threadsOf = (model: BoardModel, board: Board | undefined): ReadonlyArray<BoardThread> => model.threads ?? board?.threads ?? []

/** The camera: the reader's, or the board fitted to the screen's width. */
const cameraOf = (model: BoardModel, board: Board | undefined): Camera | null => {
	if (model.camera !== null) return model.camera
	if (board === undefined || model.viewport === null) return null
	// a whole board fitted to a phone is too small to read: fill the width, and past half size start at the top left
	return fitWidth(boardBounds(indexScene(board.shapes), board.shapes), model.viewport, { padding: 16, maxZoom: 1, minZoom: 0.5 })
}
