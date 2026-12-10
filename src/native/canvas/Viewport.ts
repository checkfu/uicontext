import { Image } from "@effect/ui-native/kit/Image"
import { Pan } from "@effect/ui-native/kit/Pan"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Subscription, UiSchema } from "effect/ui"
import * as Renderer from "effect/ui/Renderer"
import { Effect, Option, Schema, Stream } from "effect"
import { type Camera, clampZoom, toScreen, toWorld, visibleBounds, zoomLabel } from "../../canvas/Camera.ts"
import { defaultInk, defaultSticky, inkOn, parseHex } from "../../canvas/Color.ts"
import { type Box, boxFromPoints, intersects, type Point, union } from "../../canvas/Geometry.ts"
import { sortedStops } from "../../canvas/Paint.ts"
import { outlinesData, outlinesOf, pathData } from "../../canvas/Path.ts"
import { GRID_COLOR, GRID_FILL_OPACITY, GRID_LINE_OPACITY, gridPaths } from "../../canvas/LayoutGrid.ts"
import { dropGuide, guideOnScreen } from "../../canvas/Rulers.ts"
import { formatSize, type Measure, measureBetween } from "../../canvas/Snap.ts"
import { type SpacingHandle, spacingBar, spacingLabel, spacingTargets, spacingValue, spacingZones } from "../../canvas/Spacing.ts"
import { cornersOnScreen, handleAt, handlePoints, pickAt, shapeAt } from "../../canvas/Hit.ts"
import { boundsOf, connectorEnds, connectorVia, indexScene, isConnector, isHidden, isLocked, type SceneIndex, selectionBounds, type Shape, topmost } from "../../canvas/Scene.ts"
import { headPath, inkOutline, inkSize, labelBox, routePath, shapePaths, sketchRoute, stickyHeight } from "../../canvas/Sketch.ts"
import { canEdit, CanvasViewportEvents, CanvasViewportLogic, CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, namedFrames, previewOf, reduce, showsTextBar, wireOnScreen } from "../../canvas/Viewport.core.ts"
import { labels } from "../../locale/labels.ts"
import { viewportLabels } from "../../locale/en/viewport.ts"
import { Drawing, Icon, Shape as Path } from "../Icon.ts"
import { alpha, type Theme, themed, themeOf, pressFeedback } from "../Theme.ts"
import { TextBar } from "./TextBar.ts"

// a toolbar's readout keeps to a size the bar can hold, as a tab label does
const ZOOM_TEXT_MAX = 1.3

const { t } = labels(viewportLabels)

// The canvas on a phone or a tablet: the browser's rules (../../canvas/Viewport.core.ts) with a
// finger's input and native drawing. A press finds what it lands on with the scene's own hit-testing
// (../../canvas/Hit.ts), so a tap selects, a drag moves, a handle resizes or turns, and each tool
// draws exactly as in the browser. A drag that starts on empty canvas pans, as a phone expects.
//
// Two fingers pan and pinch, from anywhere: the zoom follows the distance between them and the
// world point under their middle stays under it. A press waits a moment before it counts, so a
// second finger arriving drops it instead of selecting. Telling the fingers apart needs W3C pointer
// events, which the app turns on (`RCTSetDispatchW3CPointerEvents` on iOS,
// `ReactFeatureFlags.dispatchPointerEvents` on Android). Native merges the moves of fingers on one
// view into the last one each frame, so the touch's own first finger fills in the other; without
// pointer events, two fingers only pan. The zoom buttons step the zoom everywhere. Shapes draw in
// world units on one layer that the camera moves and scales; handles, guides and cursors draw over
// it at screen size.

/** What a finger pressed, in the canvas' points: the logic's `PressedPointer` without modifier keys. */
type Press = {
	readonly x: number; readonly y: number; readonly button: number; readonly clicks: number
	readonly target: string | null; readonly handle: string | null; readonly label: boolean
}

const Point2 = Schema.Struct({ x: Schema.Number, y: Schema.Number })

const NativeMessage = UiSchema.TaggedEnum({
	MeasuredOrigin: { x: Schema.Number, y: Schema.Number },
	/** a moment after a new size: a screen sliding in has come to rest, so its place on screen is final */
	SettledLayout: {},
	/** a touch began at (x, y), screen points, with this many fingers */
	TouchedCanvas: { x: Schema.Number, y: Schema.Number, fingers: Schema.Number },
	/** press `n` waited with one finger long enough to count */
	SettledPress: { n: Schema.Number },
	/** the finger in press `n` stayed down and still long enough to open the menu */
	HeldPointer: { n: Schema.Number },
	/** the touch's first finger is at (x, y), screen points; it has moved (dx, dy) in all, with this many fingers down */
	MovedFingers: { x: Schema.Number, y: Schema.Number, dx: Schema.Number, dy: Schema.Number, fingers: Schema.Number },
	/** the last finger lifted at (x, y), screen points */
	LiftedFingers: { x: Schema.Number, y: Schema.Number },
	/** native or a scroll view took the touch */
	LostFingers: {},
	/** a finger's own pointer went down, moved or lifted, in screen points: two make a pinch */
	MovedTouchPointer: { id: Schema.Number, x: Schema.Number, y: Schema.Number, down: Schema.Boolean },
})

type Finger = { readonly id: number; readonly x: number; readonly y: number }

/** How long a finger stays down, and how far it may wander, to open the menu. */
const HOLD_MS = 450
const HOLD_SLOP = 10
/** How long a press waits for a second finger before it counts. */
const SECOND_FINGER_MS = 120

const Root = Native.ref("CanvasViewport")

/** Where the canvas sits on the screen: a finger's points arrive in screen points. */
const MeasureOrigin = Command.make("CanvasViewport.measure", { args: {} }, () =>
	Effect.flatMap(
		Renderer.Refs.use((refs) => refs.lookup(Root)),
		(node) =>
			Native.Host.useSync((host) => {
				const rect = Option.isSome(node) ? host.measure(node.value) : undefined
				return rect === undefined ? Component.noop : NativeMessage.MeasuredOrigin({ x: rect.x, y: rect.y })
			}),
	),
)

const Draft = Native.ref("CanvasViewportDraft")

/** Puts the caret back in the text being typed after a press on the text bar. */
const FocusDraft = Command.make("CanvasViewport.focusDraft", { args: {} }, () =>
	Effect.gen(function*() {
		const node = yield* Renderer.Refs.use((refs) => refs.lookup(Draft))
		const host = yield* Effect.serviceOption(Native.Host)
		if (Option.isSome(node) && Option.isSome(host)) host.value.focus(node.value)
		return Component.noop
	}))

// a finger is wider than a pointer: handles and thin lines reach further
const FINGER_SLOP = 12
const HANDLE_REACH = 22
const PILL_REACH = 14
const PIN = 28
// a whiteboard is paper in light mode; in dark its neutral paints follow the scheme (see boardPaint)
const PAPER = "#FAFAF9"
const PAPER_INK = "#6B6B66"
// room around a path for its stroke and a sketch's wobble
const PAD = 12

/** Keep and Discard, side by side, under a proposed frame's end */
const REVIEW_WIDTH = 148

const styles = themed((t) => ({
	root: { flex: 1, overflow: "hidden", backgroundColor: t.color.sidebar },
	fill: { position: "absolute", top: 0, bottom: 0, start: 0, end: 0 },
	frameName: { ...t.type.meta, position: "absolute", color: t.color.muted },
	zoomBar: {
		position: "absolute", bottom: t.space.md, end: t.space.md, flexDirection: "row", alignItems: "center",
		borderRadius: t.corner.control, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line, ...t.shadow.raised,
	},
	zoomButton: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center" },
	zoomPressed: { backgroundColor: t.color.hover },
	// the readout grows with its text, rather than wrapping "%" under the figure at large text sizes
	zoomReadout: { minWidth: t.density.control, height: t.density.control, paddingHorizontal: t.space.xs, alignItems: "center", justifyContent: "center" },
	zoomText: { ...t.type.meta, textAlign: "center", color: t.color.fg, fontVariant: ["tabular-nums"] },
	gapLabel: { position: "absolute", width: 56, marginStart: -28, marginTop: -9, alignItems: "center" },
	spacingLabel: { position: "absolute", width: 160, marginStart: -80, marginTop: -9, alignItems: "center" },
	// content color: canvas chrome: white on the measure colors, as on the web
	spacingText: { ...t.type.meta, fontVariant: ["tabular-nums"], paddingHorizontal: t.space.xs, borderRadius: t.corner.tag, overflow: "hidden", color: "#ffffff", backgroundColor: t.color.info },
	// content color: canvas chrome: white on the measure colors, as on the web
	gapText: { ...t.type.meta, fontVariant: ["tabular-nums"], paddingHorizontal: t.space.xxs, borderRadius: t.corner.tag, overflow: "hidden", color: "#ffffff", backgroundColor: t.color.danger },
	// content color: white on the person's own color
	cursorName: { ...t.type.meta, marginStart: t.space.lg, marginTop: -t.space.xxs, paddingHorizontal: t.space.xs, borderRadius: t.corner.tag, color: "#ffffff", overflow: "hidden" },
	review: {
		position: "absolute", width: REVIEW_WIDTH, flexDirection: "row", gap: t.space.xxs, padding: t.space.xxs,
		borderRadius: t.corner.control, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line, ...t.shadow.raised,
	},
	reviewButton: { flex: 1, minHeight: t.density.chip + t.space.md, alignItems: "center", justifyContent: "center", borderRadius: t.corner.tag },
	reviewPressed: { opacity: t.state.pressed },
	reviewText: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.medium },
	pin: { position: "absolute", width: PIN, height: PIN, marginStart: -PIN / 2, marginTop: -PIN, alignItems: "center", justifyContent: "center" },
	// fixed shape: a map pin, its point a sharp corner
	pinDot: { width: 24, height: 24, borderRadius: t.corner.pill, borderBottomStartRadius: 2, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: t.color.panel },
	// content color: white on the person's own color
	pinText: { ...t.type.meta, color: "#ffffff", fontWeight: t.weight.semibold },
	draft: { position: "absolute", padding: 0, color: t.color.fg },
	textBar: { position: "absolute", top: 0, start: 0, end: 0 },
} as const))

/** A text layer's face as native draws it: its family, slant and line. */
const typeOf = (font: Shape["font"], t: Theme): Native.TextStyle => ({
	...(font?.family === "Georgia" ? { fontFamily: t.os === "android" ? "serif" : "Georgia" } : font?.family === "monospace" ? { fontFamily: t.monospace } : {}),
	...(font?.italic === true ? { fontStyle: "italic" } : {}),
	...(font?.decoration === "underline" ? { textDecorationLine: "underline" } : font?.decoration === "strike" ? { textDecorationLine: "line-through" } : {}),
})

/** A color as native reads it, with an opacity folded in. */
const rgba = (hex: string, opacity = 1) => {
	const c = parseHex(hex)
	return c === null ? hex : `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Math.round(c.a * opacity * 1000) / 1000})`
}

type Paint = (hex: string, opacity?: number) => string

/**
 * A dark whiteboard's paints, as the browser draws them: its paper (white) turns to the panel and its
 * ink (near-black) to the foreground, so frames and plain text don't glare or vanish. Every other
 * color is the person's choice and stays as picked.
 */
export const boardPaint = (panel: string, fg: string): Paint => (hex, opacity = 1) => {
	const c = parseHex(hex)
	if (c === null) return rgba(hex, opacity)
	const gray = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 12
	if (gray && Math.min(c.r, c.g, c.b) > 245 && opacity === 1) return panel
	if (gray && Math.max(c.r, c.g, c.b) < 48) return opacity === 1 ? fg : rgba(fg, opacity)
	return rgba(hex, opacity)
}

/** A paint as a color native reads, its opacity folded in; null when there is none to show. */
const paint = (paints: Shape["fills"], css: Paint = rgba): string | null => {
	const p = (paints ?? []).filter((x) => x.visible !== false).at(-1)
	return p === undefined ? null : css(p.color, p.opacity ?? 1)
}

/**
 * A color as native reads it inside a gradient, which the host doesn't convert: 0xAARRGGBB as a
 * signed 32-bit number, the form both platforms parse.
 */
const processed = (hex: string, opacity: number) => {
	const c = parseHex(hex) ?? { r: 0, g: 0, b: 0, a: 1 }
	return ((Math.round(c.a * opacity * 255) << 24) | (Math.round(c.r) << 16) | (Math.round(c.g) << 8) | Math.round(c.b)) as unknown as Native.ProcessedColor
}

/** Fills with a gradient among them, stacked as background images, top first; none when all are flat. */
const gradientOf = (paints: Shape["fills"]): Native.ViewStyle => {
	const shown = (paints ?? []).filter((x) => x.visible !== false)
	if (!shown.some((p) => p.gradient !== undefined)) return {}
	const image = (p: (typeof shown)[number]): Native.Gradient => {
		const o = p.opacity ?? 1
		const stops = p.gradient === undefined ? [{ color: p.color, at: 0 }, { color: p.color, at: 1 }] : sortedStops(p.gradient)
		const colorStops: ReadonlyArray<Native.ColorStop> = stops.map((x) => ({ color: processed(x.color, o), position: `${Math.round(x.at * 1000) / 10}%` as const }))
		// a radial one fills the ellipse inside the box; native draws no conic gradient, so an angular one runs straight from its angle
		return p.gradient?.kind === "radial"
			? { type: "radial-gradient", shape: "ellipse", size: "closest-side", position: { top: "50%", left: "50%" }, colorStops }
			: { type: "linear-gradient", direction: { type: "angle", value: p.gradient?.angle ?? 180 }, colorStops }
	}
	return { backgroundColor: "transparent", backgroundImage: [...shown].reverse().map(image) }
}

const dashOf = (s: Shape, width: number) => (s.dash === "dashed" ? [width * 3, width * 2.5] : s.dash === "dotted" ? [0.1, width * 2.2] : undefined)

const polyline = (points: ReadonlyArray<Point>) => points.map((p, i) => `${i === 0 ? "M" : "L"}${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`).join("")

// the view's helper carries the native message too, so the drawing helpers take the whole union
type H = Native.H<CanvasViewportMessage | typeof NativeMessage.Type>

/**
 * A shape and what it holds, placed in the layer whose top left is the world point `o`, as the browser nests them.
 * Its text is part of the drawing, at the size the layer sets: the reader's text size doesn't scale it.
 */
const drawShape = <M>(h: Native.H<M>, index: SceneIndex, s: Shape, o: Point, sketch: boolean, editing: string | null, ids = true, css: Paint = rgba): ReadonlyArray<Native.NoTextInput<M>> => {
	if (s.hidden === true) return []
	const width = s.strokeWidth ?? (isConnector(s) || s.kind === "draw" ? 2 : 1)
	const ink = paint(s.strokes, css)
	const fill = paint(s.fills, css)
	const plainInk = css(defaultInk)
	const dash = dashOf(s, width)
	const turn: Native.ViewStyle = (s.rotation ?? 0) === 0 || isConnector(s) ? {} : { transform: [{ rotate: `${s.rotation ?? 0}deg` }] }
	// canvas coordinates: x runs left to right in any language
	const place = (b: Box, extra: Native.ViewStyle = {}): Native.ViewStyle =>
		({ position: "absolute", left: b.x - o.x, top: b.y - o.y, width: b.w, height: b.h, opacity: s.opacity ?? 1, ...extra })
	const kids = (index.children.get(s.id) ?? []).flatMap((k) => drawShape(h, index, k, s, sketch, editing, ids, css))
	if (isConnector(s)) {
		const [a, b] = connectorEnds(index, s)
		const via = connectorVia(s)
		const path = routePath(a, b, s.route, via)
		const color = ink ?? plainInk
		const heads = [headPath(s.startHead ?? "none", path.after, a, width), headPath(s.endHead ?? (s.kind === "arrow" ? "arrow" : "none"), path.before, b, width)].filter((x) => x.d !== "")
		const area = union([a, b, ...(via ?? [])].map((p) => boxFromPoints(p, p)))!
		const box = { x: area.x - PAD * 4, y: area.y - PAD * 4, w: area.w + PAD * 8, h: area.h + PAD * 8 }
		const text = editing === s.id ? "" : (s.text ?? "")
		const size = s.font?.size ?? 16
		const label = text === "" ? null : labelBox(text, size)
		return [h.view.key(s.id).style(place(box)).prop("testID", ids ? `shape-${s.id}` : undefined).children(
			Drawing(h, { width: box.w, height: box.h, origin: { x: box.x, y: box.y } }, [
				Path(h, { key: "line", d: sketch ? sketchRoute(s.id, a, b, s.route, 1, via) : path.d, stroke: color, strokeWidth: width, ...(dash === undefined ? {} : { dash }) }),
				...heads.map((head, i) => Path(h, { key: `head${i}`, d: head.d, stroke: color, strokeWidth: width, ...(head.filled ? { fill: color } : {}) })),
			]),
			label === null
				? null
				: h.view.style({ position: "absolute", left: path.mid.x - label.w / 2 - box.x, top: path.mid.y - label.h / 2 - box.y, width: label.w, height: label.h, justifyContent: "center" }).children(
					h.text.style({ fontSize: size, lineHeight: size * 1.25, color, textAlign: "center" }).prop("allowFontScaling", false).children(text),
				),
		)]
	}
	switch (s.kind) {
		case "draw": {
			const color = ink ?? plainInk
			const points = s.points ?? []
			const outline = sketch && s.highlight !== true
			const d = outline ? inkOutline(points, inkSize(width)) : polyline(points.map(([x, y]) => ({ x, y })))
			const pad = width * 2 + PAD
			return [h.view.key(s.id).style(place({ x: s.x - pad, y: s.y - pad, w: s.w + pad * 2, h: s.h + pad * 2 }, turn)).prop("testID", ids ? `shape-${s.id}` : undefined).children(
				Drawing(h, { width: s.w + pad * 2, height: s.h + pad * 2, origin: { x: -pad, y: -pad } }, [
					outline ? Path(h, { key: "ink", d, fill: color }) : Path(h, { key: "ink", d, stroke: color, strokeWidth: s.highlight === true ? width * 4 : width }),
				]),
			)]
		}
		case "path": {
			if (s.path === undefined) break
			const pad = width + PAD
			const area = outlinesOf(s).some((p) => p.closed) ? fill : null
			return [h.view.key(s.id).style(place({ x: s.x - pad, y: s.y - pad, w: s.w + pad * 2, h: s.h + pad * 2 }, turn)).prop("testID", ids ? `shape-${s.id}` : undefined).children(
				Drawing(h, { width: s.w + pad * 2, height: s.h + pad * 2, origin: { x: -pad, y: -pad } }, [
					Path(h, { key: "vector", d: outlinesData(outlinesOf(s)), ...(area === null ? {} : { fill: area, ...(s.fillRule === "evenodd" && { fillRule: "evenodd" as const }) }), ...(ink === null || width <= 0 ? {} : { stroke: ink, strokeWidth: width }) }),
				]),
			)]
		}
		case "rect":
		case "ellipse":
		case "diamond": {
			// a design's boxes are views; the rest, and everything on a whiteboard, are paths
			if (sketch || s.kind !== "rect" || (s.fillStyle ?? "solid") !== "solid") {
				const paths = shapePaths(s, sketch)
				const hatch = paths.hatch !== ""
				return [h.view.key(s.id).style(place({ x: s.x - PAD, y: s.y - PAD, w: s.w + PAD * 2, h: s.h + PAD * 2 }, turn)).prop("testID", ids ? `shape-${s.id}` : undefined).children(
					Drawing(h, { width: s.w + PAD * 2, height: s.h + PAD * 2, origin: { x: -PAD, y: -PAD } }, [
						fill === null ? null : Path(h, { key: "area", d: paths.area, fill, ...(hatch ? { fillOpacity: 0.3 } : {}) }),
						ink === null || width <= 0 ? null : Path(h, { key: "stroke", d: paths.stroke, stroke: ink, strokeWidth: width, ...(dash === undefined ? {} : { dash }) }),
					]),
				)]
			}
			break
		}
		case "text": {
			const font = s.font
			const size = font?.size ?? 16
			return [h.view.key(s.id).style(place(s, turn)).prop("testID", ids ? `shape-${s.id}` : undefined).children(
				editing === s.id
					? null
					: h.text.style({
						fontSize: size, lineHeight: size * (font?.lineHeight ?? 1.4), letterSpacing: font?.letterSpacing ?? 0,
						fontWeight: String(Math.round((font?.weight ?? 400) / 100) * 100) as "400", textAlign: font?.align ?? "left", color: fill ?? plainInk, ...typeOf(font, themeOf(h)),
					}).prop("allowFontScaling", false).children(s.text ?? ""),
			)]
		}
		case "sticky": {
			const size = s.font?.size ?? 18
			const height = Math.max(s.h, stickyHeight(s, s.text ?? ""))
			return [h.view.key(s.id).style(place({ ...s, h: height }, {
				// fixed shape: a sticky note, drawn in canvas units
				...turn, backgroundColor: fill ?? defaultSticky, borderRadius: 2, padding: 16, justifyContent: "center",
				// content color: a sticky note's drop on the canvas paper
				shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 2,
			})).prop("testID", ids ? `shape-${s.id}` : undefined).children(
				editing === s.id ? null : h.text.style({ fontSize: size, lineHeight: size * (s.font?.lineHeight ?? 1.35), color: inkOn((s.fills ?? []).at(-1)?.color ?? defaultSticky), textAlign: "center" }).prop("allowFontScaling", false).children(s.text ?? ""),
			)]
		}
		default:
			break
	}
	// frames, groups, components, instances, images and a design's boxes: a view, holding its children
	const look: Native.ViewStyle = s.kind === "group"
		? {}
		: {
			// content color: an image still loading, on the canvas paper
			...(fill === null ? (s.kind === "image" ? { backgroundColor: "#E7E5E4" } : {}) : { backgroundColor: fill }),
			...gradientOf(s.fills),
			...(ink === null ? {} : { borderWidth: width, borderColor: ink, ...(s.dash !== undefined && s.dash !== "solid" ? { borderStyle: s.dash } : {}) }),
			borderRadius: s.radius ?? 0,
			...(s.clip === true || s.kind === "image" ? { overflow: "hidden" } : {}),
		}
	// an image fills its box, cropped to it; so does a picture among a layer's fills
	const shown = s.kind === "image" ? s.src : (s.fills ?? []).filter((f) => f.visible !== false && f.image !== undefined).at(-1)?.image
	const picture = shown !== undefined ? Image(h, { source: shown, resizeMode: "cover" }).key("picture").style({ position: "absolute", top: 0, left: 0, width: s.w, height: s.h }) : null
	return [h.view.key(s.id).style(place(s, { ...turn, ...look, ...(picture === null ? {} : { overflow: "hidden" }) })).prop("testID", ids ? `shape-${s.id}` : undefined).children(picture, ...kids)]
}

/** A closed outline through screen points. */
/**
 * A scene drawn as the canvas draws it, with nothing to press: its shapes at their world places,
 * for a view that scales them, such as a file's cover. Test ids stay with the canvas's own shapes.
 */
export const drawScene = <M>(h: Native.H<M>, shapes: ReadonlyArray<Shape>, sketch: boolean): ReadonlyArray<Native.NoTextInput<M>> => {
	const index = indexScene(shapes)
	return (index.children.get(null) ?? []).flatMap((shape) => drawShape(h, index, shape, { x: 0, y: 0 }, sketch, null, false))
}

const outlineOf = (points: ReadonlyArray<Point>) => `${polyline(points)}Z`

/** The distances from the one selected layer to `measureTo`, while nothing moves. */
const measuresOf = (props: CanvasViewportProps, model: CanvasViewportModel, live: SceneIndex): ReadonlyArray<Measure> => {
	const target = props.measureTo === undefined || props.measureTo === null ? undefined : live.byId.get(props.measureTo)
	const selected = props.selection.length === 1 ? live.byId.get(props.selection[0]!) : undefined
	if (target === undefined || selected === undefined || target.id === selected.id || model.gesture._tag !== "Idle") return []
	return measureBetween(boundsOf(live, selected), boundsOf(live, target))
}

/** Layers an agent proposed that still wait for Keep or Discard. */
const proposedShapes = (props: CanvasViewportProps, live: SceneIndex) =>
	canEdit(props) ? (props.proposals ?? []).flatMap((id) => { const s = live.byId.get(id); return s === undefined ? [] : [s] }) : []

/** Where the selection's resize handles are on screen, when it has them. */
const handlesOf = (props: CanvasViewportProps, model: CanvasViewportModel, index: SceneIndex, live: SceneIndex): ReadonlyArray<Point> => {
	const g = model.gesture
	if (!canEdit(props) || props.tool !== "select" || g._tag === "Moving" || g._tag === "PathEditing") return []
	const ids = topmost(live, props.selection).filter((id) => live.byId.has(id) && !isLocked(index, index.byId.get(id) ?? live.byId.get(id)!))
	const single = ids.length === 1 ? live.byId.get(ids[0]!) : undefined
	const box = single !== undefined && !isConnector(single) ? { x: single.x, y: single.y, w: single.w, h: single.h } : selectionBounds(live, ids)
	if (box === null || ids.length === 0) return []
	const at = handlePoints(model.camera, box, single !== undefined && !isConnector(single) ? (single.rotation ?? 0) : 0)
	return [at.nw, at.ne, at.se, at.sw]
}

/** The selected auto-layout frame's gaps and paddings, on screen, each with the pill that drags it. */
const spacingOf = (props: CanvasViewportProps, model: CanvasViewportModel, index: SceneIndex, live: SceneIndex) => {
	const g = model.gesture
	if ((props.mode ?? "design") !== "design" || !canEdit(props) || props.tool !== "select" || props.selection.length !== 1 || (g._tag !== "Idle" && g._tag !== "Spacing")) return null
	const frame = live.byId.get(props.selection[0]!)
	if (frame?.layout === undefined || isLocked(index, index.byId.get(frame.id) ?? frame)) return null
	return {
		frame,
		zones: spacingZones(live, frame).map((z) => {
			const a = toScreen(model.camera, z.box)
			const band = { x: a.x, y: a.y, w: z.box.w * model.camera.zoom, h: z.box.h * model.camera.zoom }
			return { handle: z.handle, band, bar: spacingBar(frame, z.handle), at: { x: band.x + band.w / 2, y: band.y + band.h / 2 } }
		}),
	}
}

/** What the zoom bar covers, as a canvas's `insets`: what fits in view, handles included, stays clear of it. */
export const zoomBarInsets = (t: Theme) => ({ bottom: t.density.control + t.space.md * 2 })

/** What draws over the shapes at screen size: outlines, the selection's handles, a marquee, guides, a new shape. */

const overlay = (h: H, theme: Theme, props: CanvasViewportProps, model: CanvasViewportModel, index: SceneIndex, live: SceneIndex) => {
	const camera = model.camera
	const accent = theme.color.info
	const g = model.gesture
	const paths: Array<Native.Element<CanvasViewportMessage | typeof NativeMessage.Type, never, {}, "svgPath">> = []
	// frames' layout grids, under everything else drawn here
	if ((props.mode ?? "design") === "design" && props.layoutGrids !== false) {
		for (const f of live.byId.values()) {
			if (f.grids === undefined || f.grids.length === 0 || isHidden(live, f)) continue
			const grid = gridPaths(camera, f, f.grids)
			if (grid.bands !== "") paths.push(Path(h, { key: `grid-${f.id}`, d: grid.bands, fill: GRID_COLOR, fillOpacity: GRID_FILL_OPACITY }))
			if (grid.lines !== "") paths.push(Path(h, { key: `grid-lines-${f.id}`, d: grid.lines, stroke: alpha(GRID_COLOR, GRID_LINE_OPACITY), strokeWidth: 1 }))
		}
	}
	// prototype links, from a layer to the frame a tap on it opens
	if (props.mode === "prototype") for (const w of props.wires ?? []) {
		const wire = wireOnScreen(live, camera, w)
		if (wire === null) continue
		const dot = `M${wire.start.x - 4} ${wire.start.y} a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0`
		paths.push(Path(h, { key: `wire-dot-${w.id}`, d: dot, fill: accent }))
		paths.push(Path(h, { key: `wire-${w.id}`, d: wire.d, stroke: accent, strokeWidth: 1.5 }))
		paths.push(Path(h, { key: `wire-head-${w.id}`, d: wire.head, stroke: accent, strokeWidth: 1.5 }))
	}
	// inspect's distances, from the selection to the layer it's measured against
	measuresOf(props, model, live).forEach((m, i) => {
		const a = toScreen(camera, m.axis === "x" ? { x: m.from, y: m.at } : { x: m.at, y: m.from })
		const z = toScreen(camera, m.axis === "x" ? { x: m.to, y: m.at } : { x: m.at, y: m.to })
		const tick = (p: { readonly x: number; readonly y: number }) => (m.axis === "x" ? `M${p.x},${p.y - 4}v8` : `M${p.x - 4},${p.y}h8`)
		paths.push(Path(h, { key: `measure-${i}`, d: `${polyline([a, z])}${tick(a)}${tick(z)}`, stroke: theme.color.danger, strokeWidth: 1 }))
	})
	for (const mark of props.marks ?? []) {
		const s = live.byId.get(mark.id)
		if (s !== undefined) paths.push(Path(h, { key: `mark-${mark.id}`, d: outlineOf(cornersOnScreen(camera, { x: s.x, y: s.y, w: s.w, h: s.h }, s.rotation ?? 0)), stroke: mark.tone === "added" ? theme.color.success : mark.tone === "changed" ? theme.color.caution : theme.color.danger, strokeWidth: 2 }))
	}
	for (const s of proposedShapes(props, live))
		paths.push(Path(h, { key: `proposal-${s.id}`, d: outlineOf(cornersOnScreen(camera, { x: s.x, y: s.y, w: s.w, h: s.h }, 0)), stroke: theme.color.agent, strokeWidth: 1.5, dash: [6, 4] }))
	const selection = topmost(live, props.selection).filter((id) => live.byId.has(id))
	for (const id of selection) {
		const s = live.byId.get(id)!
		const b = isConnector(s) ? boundsOf(live, s) : { x: s.x, y: s.y, w: s.w, h: s.h }
		paths.push(Path(h, { key: `sel-${id}`, d: outlineOf(cornersOnScreen(camera, b, isConnector(s) ? 0 : (s.rotation ?? 0))), stroke: accent, strokeWidth: 1.5 }))
	}
	for (const peer of props.peers ?? []) {
		for (const id of peer.selection ?? []) {
			const s = live.byId.get(id)
			if (s !== undefined) paths.push(Path(h, { key: `peer-${peer.id}-${id}`, d: outlineOf(cornersOnScreen(camera, { x: s.x, y: s.y, w: s.w, h: s.h }, s.rotation ?? 0)), stroke: peer.color, strokeWidth: 1.5 }))
		}
	}
	const spacing = spacingOf(props, model, index, live)
	if (spacing !== null) spacing.zones.forEach((z, i) => {
		// the sides a drag sets, and the one whose value it snapped to, show stronger
		const active = g._tag === "Spacing" && spacingTargets(g.handle, g.sides).includes(z.handle)
		const matched = g._tag === "Spacing" && !active && g.hit !== null && spacingValue(spacing.frame, z.handle) === g.hit
		const b = z.band
		if (b.w > 0 && b.h > 0) paths.push(Path(h, { key: `spacing-band-${i}`, d: `M${b.x},${b.y}h${b.w}v${b.h}h${-b.w}Z`, fill: accent, fillOpacity: active || matched ? 0.2 : 0.08 }))
		const [w, ht] = z.bar === "v" ? [6, 18] : [18, 6]
		paths.push(Path(h, { key: `spacing-pill-${i}`, d: `M${z.at.x - w / 2 + 3},${z.at.y - ht / 2}h${w - 6}a3,3 0 0 1 3,3v${ht - 6}a3,3 0 0 1 -3,3h${6 - w}a3,3 0 0 1 -3,-3v${6 - ht}a3,3 0 0 1 3,-3Z`, fill: active || matched ? accent : theme.color.panel, stroke: accent, strokeWidth: 1.5 }))
	})
	handlesOf(props, model, index, live).forEach((p, i) => {
		paths.push(Path(h, { key: `handle-${i}`, d: `M${p.x - 5},${p.y - 5}h10v10h-10Z`, fill: theme.color.panel, stroke: accent, strokeWidth: 1.5 }))
	})
	if (g._tag === "Marquee") {
		const b = boxFromPoints(toScreen(camera, g.start), toScreen(camera, g.current))
		paths.push(Path(h, { key: "marquee", d: `M${b.x},${b.y}h${b.w}v${b.h}h${-b.w}Z`, fill: accent, fillOpacity: 0.08, stroke: accent, strokeWidth: 1 }))
	}
	if (g._tag === "Creating") {
		const b = boxFromPoints(toScreen(camera, g.start), toScreen(camera, g.current))
		paths.push(g.kind === "line" || g.kind === "arrow"
			? Path(h, { key: "creating", d: polyline([toScreen(camera, g.start), toScreen(camera, g.current)]), stroke: accent, strokeWidth: 2 })
			: Path(h, { key: "creating", d: `M${b.x},${b.y}h${b.w}v${b.h}h${-b.w}Z`, stroke: accent, strokeWidth: 1.5, dash: [4, 3] }))
	}
	if (g._tag === "Drawing" || g._tag === "Lasering") {
		const color = g._tag === "Lasering" ? theme.color.danger : (props.sketch !== undefined && theme.scheme === "dark" ? boardPaint(theme.color.panel, theme.color.fg) : rgba)(props.drawStyle?.stroke ?? defaultInk)
		paths.push(Path(h, { key: "ink", d: polyline(g.points.map(([x, y]) => toScreen(camera, { x, y }))), stroke: color, strokeWidth: Math.max(2, (props.drawStyle?.strokeWidth ?? 2) * camera.zoom) }))
	}
	if (g._tag === "Penning") {
		// the path so far, each node as a square; the first is larger, as a tap there closes the path
		const nodes = g.nodes.map((n) => {
			const at = toScreen(camera, n)
			return { x: at.x, y: at.y, ...(n.in && { in: { x: n.in.x * camera.zoom, y: n.in.y * camera.zoom } }), ...(n.out && { out: { x: n.out.x * camera.zoom, y: n.out.y * camera.zoom } }) }
		})
		paths.push(Path(h, { key: "pen", d: pathData({ nodes, closed: false }), stroke: accent, strokeWidth: 1.5 }))
		nodes.forEach((n, i) => {
			const r = i === 0 && nodes.length >= 2 ? 6 : 4.5
			paths.push(Path(h, { key: `pen-node-${i}`, d: `M${n.x - r},${n.y - r}h${r * 2}v${r * 2}h${-r * 2}Z`, fill: theme.color.panel, stroke: accent, strokeWidth: 1.5 }))
		})
	}
	const editing = g._tag === "PathEditing" ? live.byId.get(g.id) : undefined
	if (g._tag === "PathEditing" && editing?.path !== undefined) {
		// the path's nodes and handles, the last pressed filled
		const nodes = (g.drag?.nodes ?? editing.path.nodes).map((n) => {
			const at = toScreen(camera, { x: editing.x + n.x, y: editing.y + n.y })
			return { x: at.x, y: at.y, ...(n.in && { in: { x: n.in.x * camera.zoom, y: n.in.y * camera.zoom } }), ...(n.out && { out: { x: n.out.x * camera.zoom, y: n.out.y * camera.zoom } }) }
		})
		paths.push(Path(h, { key: "path-edit", d: pathData({ nodes, closed: editing.path.closed }), stroke: accent, strokeWidth: 1.5 }))
		nodes.forEach((n, i) => {
			for (const [side, v] of [["in", n.in], ["out", n.out]] as const) {
				if (v === undefined) continue
				paths.push(Path(h, { key: `path-arm-${side}-${i}`, d: polyline([n, { x: n.x + v.x, y: n.y + v.y }]), stroke: accent, strokeWidth: 1 }))
				paths.push(Path(h, { key: `path-handle-${side}-${i}`, d: `M${n.x + v.x - 4},${n.y + v.y - 4}h8v8h-8Z`, fill: theme.color.panel, stroke: accent, strokeWidth: 1.5 }))
			}
			paths.push(Path(h, { key: `path-node-${i}`, d: `M${n.x - 5},${n.y - 5}h10v10h-10Z`, fill: i === g.active ? accent : theme.color.panel, stroke: accent, strokeWidth: 1.5 }))
		})
	}
	const guides = g._tag === "Moving" || g._tag === "Resizing" ? g.guides : []
	guides.forEach((guide, i) => {
		const a = toScreen(camera, guide.axis === "x" ? { x: guide.at, y: guide.from } : { x: guide.from, y: guide.at })
		const z = toScreen(camera, guide.axis === "x" ? { x: guide.at, y: guide.to } : { x: guide.to, y: guide.at })
		paths.push(Path(h, { key: `guide-${i}`, d: polyline([a, z]), stroke: theme.color.danger, strokeWidth: 1 }))
	})
	// where dragged layers land in their auto-layout frame
	if (g._tag === "Moving" && g.started && g.slot !== null) paths.push(Path(h, { key: "slot", d: polyline([toScreen(camera, g.slot.from), toScreen(camera, g.slot.to)]), stroke: accent, strokeWidth: 2 }))
	// equal gaps and matched sizes: a line with a tick at each end
	// and the distances to what's nearest
	const gaps = g._tag === "Moving" || g._tag === "Resizing" ? [...g.gaps, ...g.hints] : []
	gaps.forEach((gap, i) => {
		const a = toScreen(camera, gap.axis === "x" ? { x: gap.from, y: gap.at } : { x: gap.at, y: gap.from })
		const z = toScreen(camera, gap.axis === "x" ? { x: gap.to, y: gap.at } : { x: gap.at, y: gap.to })
		const tick = (p: { readonly x: number; readonly y: number }) => (gap.axis === "x" ? `M${p.x},${p.y - 4}v8` : `M${p.x - 4},${p.y}h8`)
		paths.push(Path(h, { key: `gap-${i}`, d: `${polyline([a, z])}${tick(a)}${tick(z)}`, stroke: theme.color.danger, strokeWidth: 1 }))
	})
	// before the first measure, a drawing larger than any screen: the canvas clips it
	const size = model.size.w === 0 ? { w: 2048, h: 2048 } : model.size
	// ruler guides, across the canvas; one being dragged shows where it lands
	const shown = g._tag === "Guiding" ? dropGuide(props.guides ?? [], g, g.off) : props.guides ?? []
	shown.forEach((guide, i) => {
		const at = guideOnScreen(camera, guide)
		paths.push(Path(h, { key: `ruler-guide-${i}`, d: guide.axis === "x" ? `M${at},0V${size.h}` : `M0,${at}H${size.w}`, stroke: theme.color.danger, strokeWidth: 1 }))
	})
	return Drawing(h, { width: size.w, height: size.h, testID: "canvas-overlay" }, paths)
}

const cameraTransform = (camera: Camera): Native.ViewStyle => ({
	position: "absolute", top: 0, left: 0, width: 1, height: 1, transformOrigin: [0, 0, 0],
	transform: [{ translateX: -camera.x * camera.zoom }, { translateY: -camera.y * camera.zoom }, { scale: camera.zoom }],
})

/** A screen point in the canvas' own points. */
const localOf = (m: { readonly origin: Point }, p: Point): Point => ({ x: p.x - m.origin.x, y: p.y - m.origin.y })

/** The shape a finger at `p`, canvas points, is over. */
const targetAt = (props: CanvasViewportProps, m: CanvasViewportModel, p: Point) =>
	shapeAt(indexScene(props.shapes), toWorld(m.camera, p), { zoom: m.camera.zoom, slop: FINGER_SLOP })

/** What a finger at `p`, canvas points, presses: a handle of the selection, a frame's name, else a shape; nothing under it pans. */
const pressAt = (props: CanvasViewportProps, m: CanvasViewportModel, p: Point): Press => {
	const camera = m.camera
	const index = indexScene(props.shapes)
	const world = toWorld(camera, p)
	const ids = topmost(index, props.selection).filter((id) => index.byId.has(id) && !isLocked(index, index.byId.get(id)!))
	const single = ids.length === 1 ? index.byId.get(ids[0]!) : undefined
	const box = single !== undefined && !isConnector(single) ? { x: single.x, y: single.y, w: single.w, h: single.h } : selectionBounds(index, ids)
	const editingPath = m.gesture._tag === "PathEditing"
	const handle = props.tool === "select" && canEdit(props) && box !== null && !editingPath
		? handleAt(camera, box, single !== undefined && !isConnector(single) ? (single.rotation ?? 0) : 0, p, { resizable: true, rotatable: ids.length === 1, reach: HANDLE_REACH })
		: null
	// the selected auto-layout frame's gap or padding pill nearest the finger: an edge gives way to a
	// pill right under the finger (a thin padding's pill sits by the edge), a corner never does
	const edge = handle === "n" || handle === "e" || handle === "s" || handle === "w"
	const spacing = handle === null || edge ? spacingOf(props, m, index, index) : null
	const pill = spacing?.zones
		.map((z) => ({ handle: z.handle, d: Math.hypot(z.at.x - p.x, z.at.y - p.y) }))
		.filter((z) => z.d <= (edge ? PILL_REACH : HANDLE_REACH))
		.sort((a, b) => a.d - b.d)[0]
	if (spacing !== null && pill !== undefined) return { ...p, button: 0, clicks: 1, target: spacing.frame.id, handle: pill.handle satisfies SpacingHandle, label: false }
	// a frame's name, over its top left corner, picks the frame
	const named = props.tool === "select" && handle === null
		? [...(index.children.get(null) ?? [])].reverse().find((f) => {
			if ((f.kind !== "frame" && f.kind !== "component") || f.hidden === true) return false
			const at = toScreen(camera, f)
			return p.x >= at.x && p.x <= at.x + Math.max(40, f.w * camera.zoom) && p.y >= at.y - 22 && p.y < at.y
		})
		: undefined
	if (named !== undefined) return { ...p, button: 0, clicks: 1, target: named.id, handle: null, label: true }
	const target = shapeAt(index, world, { zoom: camera.zoom, slop: FINGER_SLOP })
	const empty = props.tool === "select" && handle === null && pickAt(index, world, { zoom: camera.zoom, slop: FINGER_SLOP, scope: m.scope }) === null
	// a finger has no double-click: a tap on the selected path opens its nodes
	const again = !editingPath && single?.kind === "path" && target === single.id
	return { ...p, button: empty && !editingPath ? 1 : 0, clicks: again ? 2 : 1, target, handle, label: false }
}

type Fingers = {
	readonly origin: Point
	readonly held: unknown
	readonly pending: Point | null
	readonly lifted: Point | null
	readonly touches: ReadonlyArray<Finger>
	readonly two: boolean
	readonly pinch: { readonly distance: number; readonly zoom: number; readonly mid: Point } | null
}
type Step<M> = { readonly model: M; readonly events: ReturnType<typeof reduce>["events"] }

/** Hands a waiting press to the logic: it's one finger's after all. */
const commit = <M extends CanvasViewportModel & Fingers>(props: CanvasViewportProps, m: M): Step<M> => {
	if (m.pending === null) return { model: m, events: [] }
	const press = pressAt(props, m, localOf(m, m.pending))
	const r = reduce(props, m, CanvasViewportMessage.PressedPointer({ ...press, shift: false, alt: false, mod: false }))
	return { model: { ...m, ...r.model, pending: null }, events: r.events }
}

/** A second finger takes the touch: a press still waiting never happens, and what one finger began stops. */
const twoFingers = <M extends CanvasViewportModel & Fingers>(props: CanvasViewportProps, m: M): Step<M> => {
	const base: M = { ...m, pending: null, held: null, two: true, pinch: null }
	if (m.pending !== null) return { model: base, events: [] }
	// a path being drawn keeps its nodes
	const g = m.gesture._tag
	const r = reduce(props, base, g === "Penning" || g === "PathEditing"
		? CanvasViewportMessage.ReleasedPointer({ x: 0, y: 0, target: null, shift: false, alt: false, mod: false })
		: CanvasViewportMessage.CancelledPointer())
	return { model: { ...base, ...r.model }, events: r.events }
}

/**
 * The fingers moved: the zoom is the one the pinch began with, times how far apart the first two
 * are now against then, about their middle, and the world point under their middle follows it.
 * The middle is kept in screen points: the canvas' place may be read again mid-pinch, as when the
 * screen it's on has just slid in, and that must not move the camera.
 */
const pinched = <M extends CanvasViewportModel & Fingers>(props: CanvasViewportProps, m: M, touches: ReadonlyArray<Finger>): Step<M> => {
	const [a, b] = [touches[0]!, touches[1]!]
	const distance = Math.hypot(a.x - b.x, a.y - b.y)
	const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
	const pinch = m.pinch
	if (pinch === null || distance < 1) return { model: { ...m, touches, pinch: distance < 1 ? null : { distance, zoom: m.camera.zoom, mid } }, events: [] }
	const zoom = clampZoom((pinch.zoom * distance) / pinch.distance)
	const r = reduce(props, m, CanvasViewportMessage.PinchedViewport({ ...localOf(m, pinch.mid), scale: zoom / m.camera.zoom, dx: mid.x - pinch.mid.x, dy: mid.y - pinch.mid.y }))
	return { model: { ...m, ...r.model, touches, pinch: { ...pinch, mid } }, events: r.events }
}

/** The last finger lifted at `p`, screen points: a press still waiting counts, and the touch ends there. */
const lift = <M extends CanvasViewportModel & Fingers>(props: CanvasViewportProps, m: M, p: Point): Step<M> => {
	const rest = { held: null, pending: null, lifted: null, fingers: 0, travel: { x: 0, y: 0 }, touches: [], two: false, pinch: null }
	if (m.two) return { model: { ...m, ...rest }, events: [] }
	const pressed = commit(props, m)
	const at = localOf(m, p)
	const target = targetAt(props, m, at)
	// a press still waiting never moved past the slop: it still ends where the finger lifts
	const moved = m.pending !== null && (p.x !== m.pending.x || p.y !== m.pending.y)
		? reduce(props, pressed.model, CanvasViewportMessage.MovedPointer({ ...at, target, pressed: true, shift: false, alt: false, mod: false }))
		: { model: pressed.model, events: [] }
	const before = { ...pressed.model, ...moved.model }
	const released = reduce(props, before, CanvasViewportMessage.ReleasedPointer({ ...at, target, shift: false, alt: false, mod: false }))
	// a press on empty canvas pans; one that never moved off is a tap there, and clears the selection
	const tapped = props.tool === "select" && m.held !== null && before.gesture._tag === "Panning" && props.selection.length > 0
	const cleared = tapped ? [CanvasViewportEvents.RequestedSelect({ ids: [] })] : []
	return { model: { ...before, ...released.model, ...rest }, events: [...pressed.events, ...moved.events, ...released.events, ...cleared] }
}

/**
 * The infinite canvas, finished for native: the same props, rules and events as the browser's
 * `CanvasViewport`. Put it in a view with a size; it fills it.
 *
 *   CanvasViewport(h, { props: { label: "Home", shapes, selection, tool },
 *     onEmit: { RequestedSelect: ..., RequestedChange: ..., RequestedMoveCamera: ... } })
 */
export const CanvasViewport = /* @__PURE__ */ Native.component(CanvasViewportLogic, {
	message: NativeMessage,
	model: Schema.Struct({
		origin: Schema.Struct({ x: Schema.Number, y: Schema.Number }),
		/** the press that may become a long press, in screen points, and how many presses there have been */
		held: Schema.NullOr(Schema.Struct({ x: Schema.Number, y: Schema.Number, n: Schema.Number })),
		presses: Schema.Number,
		/** where a press not yet passed to the logic landed, in screen points: a second finger may still make it a pinch */
		pending: Schema.NullOr(Point2),
		/** fingers down at the last move */
		fingers: Schema.Number,
		/** the touch's distance at the last move, as the pan reports it */
		travel: Point2,
		/** each finger's pointer while it's down, in screen points */
		touches: Schema.Array(Schema.Struct({ id: Schema.Number, x: Schema.Number, y: Schema.Number })),
		/** two fingers have this touch: one finger's press and drag are over until all lift */
		two: Schema.Boolean,
		/** the pinch so far: the fingers' distance and the zoom when it began, and their middle at the last move, in screen points */
		pinch: Schema.NullOr(Schema.Struct({ distance: Schema.Number, zoom: Schema.Number, mid: Point2 })),
		/** the canvas' place was read since this touch began */
		placed: Schema.Boolean,
		/** where the last finger lifted while the press waited for the canvas' place */
		lifted: Schema.NullOr(Point2),
	}),
}).make({
	init: () => ({ origin: { x: 0, y: 0 }, held: null, presses: 0, pending: null, fingers: 0, travel: { x: 0, y: 0 }, touches: [], two: false, pinch: null, placed: false, lifted: null }),
	subscriptions: ($) => {
		const held = $.model.held
		return [
			$.model.size.w > 0 && Subscription.make("CanvasViewport.settle", `${$.model.size.w}x${$.model.size.h}`, () => Stream.fromEffect(Effect.as(Effect.sleep("500 millis"), NativeMessage.SettledLayout()))),
			$.model.pending !== null && Subscription.make("CanvasViewport.press", String($.model.presses), () => Stream.fromEffect(Effect.as(Effect.sleep(`${SECOND_FINGER_MS} millis`), NativeMessage.SettledPress({ n: $.model.presses })))),
			held !== null && Subscription.make("CanvasViewport.hold", String(held.n), () => Stream.fromEffect(Effect.as(Effect.sleep(`${HOLD_MS} millis`), NativeMessage.HeldPointer({ n: held.n }))))]
	},
	update: {
		TouchedCanvas: ($, { x, y, fingers }) => {
			const n = $.model.presses + 1
			const m = { ...$.model, presses: n, pending: { x, y }, held: { x, y, n }, fingers, travel: { x: 0, y: 0 }, two: false, pinch: null, placed: false, lifted: null }
			// the canvas may have moved since it was last measured, as when a screen slides in: the press
			// waits, so it reads the place found now
			return $.set(fingers >= 2 || m.touches.length >= 2 ? twoFingers($.props, m).model : m).run(MeasureOrigin.make())
		},
		SettledPress: ($, { n }) => {
			if ($.model.pending === null || $.model.presses !== n) return $.model
			// the place never came: the tap ends where it was last read
			const r = $.model.lifted === null ? commit($.props, $.model) : lift($.props, $.model, $.model.lifted)
			return $.set(r.model).emit(...r.events)
		},
		MovedFingers: ($, { x, y, dx, dy, fingers }) => {
			const m = $.model
			const travel = { x: dx, y: dy }
			if (fingers >= 2 || m.two) {
				const two = m.two ? { model: m, events: [] } : twoFingers($.props, m)
				const t = two.model
				// with each finger's pointer, the touch's first finger fills in the move native merged away
				if (t.touches.length >= 2) {
					const near = [...t.touches].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]!
					const touches = t.touches.map((f) => (f.id === near.id ? { id: f.id, x, y } : f))
					const r = pinched($.props, { ...t, fingers, travel }, touches)
					return $.set(r.model).emit(...two.events, ...r.events)
				}
				// without them, the fingers pan together
				const r = reduce($.props, t, CanvasViewportMessage.PinchedViewport({ x: 0, y: 0, scale: 1, dx: dx - m.travel.x, dy: dy - m.travel.y }))
				return $.set({ ...t, ...r.model, fingers, travel }).emit(...two.events, ...r.events)
			}
			const at = localOf(m, { x, y })
			const held = m.held === null || Math.hypot(x - m.held.x, y - m.held.y) <= HOLD_SLOP ? m.held : null
			// a press waits until its finger moves off, or lifts, or a moment passes
			if (m.pending !== null && held !== null) return $.set({ ...m, fingers, travel })
			const pressed = commit($.props, m)
			const moved = reduce($.props, pressed.model, CanvasViewportMessage.MovedPointer({ ...at, target: targetAt($.props, m, at), pressed: true, shift: false, alt: false, mod: false }))
			return $.set({ ...pressed.model, ...moved.model, held, fingers, travel }).emit(...pressed.events, ...moved.events)
		},
		LiftedFingers: ($, { x, y }) => {
			const m = $.model
			// a quick tap can lift before the canvas' place is read: it ends once it is
			if (!m.two && m.pending !== null && !m.placed) return $.evolve({ lifted: { x, y } })
			const r = lift($.props, m, { x, y })
			return $.set(r.model).emit(...r.events)
		},
		LostFingers: ($) => {
			const m = { ...$.model, held: null, pending: null, fingers: 0, travel: { x: 0, y: 0 }, touches: [], two: false, pinch: null, lifted: null }
			return $.set({ ...m, ...reduce($.props, m, CanvasViewportMessage.CancelledPointer()).model })
		},
		MovedTouchPointer: ($, { id, x, y, down }) => {
			const m = $.model
			const was = m.touches.find((f) => f.id === id)
			if (!down) {
				if (was === undefined) return m
				// a finger lifting ends the pinch; the one left pans, and drags nothing
				return $.evolve({ touches: m.touches.filter((f) => f.id !== id), pinch: null })
			}
			if (was === undefined) {
				const touches = [...m.touches, { id, x, y }]
				if (touches.length < 2) return $.evolve({ touches })
				const two = m.two ? { model: m, events: [] } : twoFingers($.props, m)
				const r = pinched($.props, two.model, touches)
				return $.set(r.model).emit(...two.events, ...r.events)
			}
			const touches: ReadonlyArray<Finger> = m.touches.map((f) => (f.id === id ? { id, x, y } : f))
			if (!m.two || touches.length < 2) return $.evolve({ touches })
			const r = pinched($.props, m, touches)
			return $.set(r.model).emit(...r.events)
		},
		HeldPointer: ($, { n }) => {
			const held = $.model.held
			if (held === null || held.n !== n || $.props.tool !== "select") return $.model
			const pressed = commit($.props, $.model)
			const g = pressed.model.gesture._tag
			if (g !== "Moving" && g !== "Panning" && g !== "Marquee") return $.set(pressed.model).emit(...pressed.events)
			// the press stops being a drag, and the menu opens for what's under it
			const still = reduce($.props, pressed.model, CanvasViewportMessage.CancelledPointer())
			const opened = reduce($.props, still.model, CanvasViewportMessage.OpenedMenu({ target: targetAt($.props, $.model, localOf($.model, held)), mod: false }))
			return $.set({ ...pressed.model, ...opened.model, held: null }).emit(...pressed.events, ...opened.events)
		},
		// the logic keeps the size; the screen position is the host's to find
		MeasuredViewport: ($) => $.run(MeasureOrigin.make()),
		// the size alone doesn't tell when a screen stops sliding in, or moves later: measure again
		SettledLayout: ($) => $.run(MeasureOrigin.make()),
		PickedTextFormat: ($) => ($.model.editing === null ? $.model : $.run(FocusDraft.make())),
		MeasuredOrigin: ($, { x, y }) => {
			const m = { ...$.model, origin: { x, y }, placed: true }
			if (m.lifted === null) return x === $.model.origin.x && y === $.model.origin.y && $.model.placed ? $.model : $.set(m)
			const r = lift($.props, m, m.lifted)
			return $.set(r.model).emit(...r.events)
		},
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const camera = model.camera
		const index = indexScene(props.shapes)
		const preview = previewOf(props, index, model.gesture, model.dropped)
		const live = preview.size === 0 ? index : indexScene(props.shapes.map((shape) => preview.get(shape.id) ?? shape))
		const sketch = props.sketch === true
		// a board, drawn by hand or clean, follows the scheme; a design file keeps its colors
		const dark = props.sketch !== undefined && theme.scheme === "dark"
		const css = dark ? boardPaint(theme.color.panel, theme.color.fg) : rgba

		const top = (index.children.get(null) ?? [])
		const named = top.filter((f) => (f.kind === "frame" || f.kind === "component") && f.hidden !== true)
		// only the layers on or near the screen are built: a 1,000-layer page pans without building them all
		const view = visibleBounds(camera, model.size)
		const margin = 200 / camera.zoom
		const near = { x: view.x - margin, y: view.y - margin, w: view.w + 2 * margin, h: view.h + 2 * margin }
		const onScreen = (shape: Shape) => model.size.w === 0 || preview.has(shape.id) || shape.id === model.editing || intersects(boundsOf(live, live.byId.get(shape.id) ?? shape), near)
		const shapes = top.filter(onScreen).flatMap((shape) => drawShape(h, live, live.byId.get(shape.id) ?? shape, { x: 0, y: 0 }, sketch, model.editing, true, css))
		const namedNear = named.filter((f) => intersects(boundsOf(live, live.byId.get(f.id) ?? f), near))
		const roomy = namedFrames(namedNear.map((f) => ({ id: f.id, ...boundsOf(live, live.byId.get(f.id) ?? f) })), camera.zoom, 10, props.selection)
		const names = namedNear.filter((f) => roomy.has(f.id)).map((f) => {
			const p = toScreen(camera, live.byId.get(f.id) ?? f)
			// on a whiteboard's paper the name reads in a paper-side gray, whatever the theme
			return h.text.key(`name-${f.id}`).style({ ...s.frameName, ...(sketch && !dark ? { color: PAPER_INK } : {}), left: p.x, top: p.y - 18, maxWidth: Math.max(40, f.w * camera.zoom) }).prop("numberOfLines", 1).prop("allowFontScaling", false).children(f.name)
		})
		// each equal gap or matched size, with its number at the middle of its line
		const gesture = model.gesture
		const gapLabels = (gesture._tag === "Moving" || gesture._tag === "Resizing" ? [...gesture.gaps, ...gesture.hints] : measuresOf(props, model, live)).map((gap, i) => {
			const mid = toScreen(camera, gap.axis === "x" ? { x: (gap.from + gap.to) / 2, y: gap.at } : { x: gap.at, y: (gap.from + gap.to) / 2 })
			return h.view.key(`gap-label-${i}`).style({ ...s.gapLabel, left: mid.x, top: mid.y }).children(h.text.style(s.gapText).children(formatSize(gap.size)))
		})
		// a gap or padding being dragged: what it's set to, in its middle
		const spacingZone = gesture._tag === "Spacing" ? spacingOf(props, model, index, live)?.zones.find((z) => z.handle === gesture.handle) : undefined
		const spacingValueLabel = gesture._tag === "Spacing" && spacingZone !== undefined
			? h.view.key("spacing-value").style({ ...s.spacingLabel, left: spacingZone.at.x, top: spacingZone.at.y }).children(h.text.style(s.spacingText).prop("numberOfLines", 1).children(t(h, spacingLabel(gesture.handle, gesture.sides), { value: formatSize(gesture.value) })))
			: null
		const cursors = (props.peers ?? []).flatMap((peer) => {
			if (peer.cursor === undefined || peer.cursor === null) return []
			const p = toScreen(camera, peer.cursor)
			return [h.view.key(`cursor-${peer.id}`).style({ position: "absolute", left: p.x, top: p.y, width: 200, alignItems: "flex-start" }).prop("pointerEvents", "none").prop("testID", `cursor-${peer.id}`).children(
				// content color: the cursor's white edge on the person's own color
				Drawing(h, { width: 16, height: 18 }, [Path(h, { key: "arrow", d: "M1,1L1,15L5,11L8,17L10,16L7,10L13,10Z", fill: peer.color, stroke: "#ffffff", strokeWidth: 1 })]),
				h.text.style({ ...s.cursorName, backgroundColor: peer.color }).prop("numberOfLines", 1).children(peer.name),
			)]
		})
		// a pin by a handle steps back: it draws under it, faint, and leaves the touch to the handle
		const handles = handlesOf(props, model, index, live)
		const pins = (props.pins ?? []).map((pin) => {
			const p = toScreen(camera, pin)
			const active = props.activePin === pin.id
			// the pin stands on its point, PIN wide and tall
			const covers = handles.some((at) => Math.abs(at.x - p.x) < PIN / 2 + HANDLE_REACH && at.y > p.y - PIN - HANDLE_REACH && at.y < p.y + HANDLE_REACH)
			return Pressable(h, { onPress: CanvasViewportMessage.ClickedPin({ id: pin.id }), props: { hitSlop: covers ? 0 : 8 } })
				.key(`pin-${pin.id}`)
				.style({ ...s.pin, left: p.x, top: p.y, ...(covers ? { opacity: 0.3 } : pin.resolved === true ? { opacity: 0.5 } : {}) })
				.prop("pointerEvents", covers ? "none" : "auto")
				.prop("role", "button")
				.prop("accessibilityLabel", t(h, "viewport.pinLabel", { author: pin.author, preview: pin.preview ?? "", count: pin.count }))
				.prop("testID", `pin-${pin.id}`)
				.children(h.view.style({ ...s.pinDot, backgroundColor: pin.color ?? theme.color.fg, ...(active ? { transform: [{ scale: 1.15 }] } : {}) }).children(
					h.text.style(s.pinText).children(String(pin.count)),
				))
		})
		// a frame narrower on screen than Keep and Discard leaves them to the host's own bar
		const reviews = proposedShapes(props, live).filter((shape) => shape.w * camera.zoom >= REVIEW_WIDTH).map((shape) => {
			const at = toScreen(camera, { x: shape.x + shape.w, y: shape.y + shape.h })
			const button = (keep: boolean) => Pressable(h, { onPress: CanvasViewportMessage.ReviewedProposal({ id: shape.id, keep }), props: { ...pressFeedback(s.reviewPressed), hitSlop: 4 } })
				.key(keep ? "keep" : "discard")
				.style({ ...s.reviewButton, ...(keep ? { backgroundColor: theme.color.agent } : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", t(h, keep ? "viewport.keepName" : "viewport.discardName", { name: shape.name }))
				.children(h.text.style({ ...s.reviewText, ...(keep ? { color: theme.color.panel } : {}) }).children(t(h, keep ? "viewport.keep" : "viewport.discard")))
			return h.view.key(`review-${shape.id}`).style({ ...s.review, left: at.x - REVIEW_WIDTH, top: at.y + 6 })
				.prop("accessibilityLabel", t(h, "viewport.reviewName", { name: shape.name }))
				.prop("testID", `review-${shape.id}`)
				.children(button(false), button(true))
		})
		const editing = model.editing === null ? undefined : live.byId.get(model.editing)
		const draft = editing === undefined
			? null
			: (() => {
				const b = { ...toScreen(camera, editing), w: editing.w * camera.zoom, h: Math.max(editing.h, stickyHeight(editing, model.draft)) * camera.zoom }
				const size = (editing.font?.size ?? 16) * camera.zoom
				return h.input
					.key(`draft-${editing.id}`)
					.ref(Draft)
					.style({
						...s.draft, left: b.x, top: b.y, width: Math.max(b.w, 40), minHeight: b.h, fontSize: size, textAlign: editing.kind === "sticky" ? "center" : (editing.font?.align ?? "left"),
						...(editing.kind === "text" ? { fontWeight: String(Math.round((editing.font?.weight ?? 400) / 100) * 100) as "400", color: paint(editing.fills, css) ?? css(defaultInk), ...typeOf(editing.font, theme) } : {}),
					})
					.value(model.draft)
					.prop("allowFontScaling", false)
					.prop("multiline", true)
					.prop("autoFocus", true)
					.prop("accessibilityLabel", editing.kind === "sticky" ? t(h, "viewport.noteText") : t(h, "viewport.text"))
					.prop("testID", "canvas-draft")
					.on("input", ({ value }) => CanvasViewportMessage.UpdatedDraft({ text: value }))
					.on("blur", CanvasViewportMessage.FinishedDraft())
			})()

		const canvas = Pan(h, {
			onStart: (g) => NativeMessage.TouchedCanvas({ x: g.x0, y: g.y0, fingers: g.numberActiveTouches }),
			onMove: (g) => NativeMessage.MovedFingers({ x: g.moveX, y: g.moveY, dx: g.dx, dy: g.dy, fingers: g.numberActiveTouches }),
			onEnd: (g) => NativeMessage.LiftedFingers({ x: g.moveX, y: g.moveY }),
			onCancel: NativeMessage.LostFingers(),
			props: { threshold: 0 },
		})
			.ref(Root)
			.on("pointerDown", (p) => (p.pointerType === "touch" ? NativeMessage.MovedTouchPointer({ id: p.pointerId, x: p.pageX, y: p.pageY, down: true }) : undefined))
			.on("pointerMove", (p) => (p.pointerType === "touch" ? NativeMessage.MovedTouchPointer({ id: p.pointerId, x: p.pageX, y: p.pageY, down: true }) : undefined))
			.on("pointerUp", (p) => NativeMessage.MovedTouchPointer({ id: p.pointerId, x: p.pageX, y: p.pageY, down: false }))
			.on("pointerCancel", (p) => NativeMessage.MovedTouchPointer({ id: p.pointerId, x: p.pageX, y: p.pageY, down: false }))
			.style(s.fill)
			.on("layout", ({ layout }) => CanvasViewportMessage.MeasuredViewport({ w: layout.width, h: layout.height }))
			.prop("accessibilityLabel", props.label)
			.prop("testID", "canvas")
			.children(
				h.view.key("world").style(cameraTransform(camera)).prop("pointerEvents", "none").prop("testID", "canvas-world").children(...shapes),
				...pins,
				h.view.key("overlay").style(s.fill).prop("pointerEvents", "none").children(overlay(h, theme, props, model, index, live), ...names, ...gapLabels, spacingValueLabel, ...cursors),
				...reviews,
			)

		const zoomButton = (label: string, message: CanvasViewportMessage, icon: "minus" | "plus") =>
			Pressable(h, { onPress: message, props: { ...pressFeedback(s.zoomPressed), hitSlop: 4 } })
				.style(s.zoomButton)
				.prop("role", "button")
				.prop("accessibilityLabel", label)
				.children(Icon(h, icon, 16))
		const zoom = h.view.style(s.zoomBar).children(
			zoomButton(t(h, "viewport.zoomOut"), CanvasViewportMessage.ClickedZoomOut(), "minus"),
			Pressable(h, { onPress: CanvasViewportMessage.PickedZoom({ value: "fit" }), props: { ...pressFeedback(s.zoomPressed) } })
				.style(s.zoomReadout)
				.prop("role", "button")
				// the zoom it shows, then what a press does
				.prop("accessibilityLabel", `${zoomLabel(camera.zoom)}, ${t(h, "viewport.zoomToFit")}`)
				.children(h.text.style(s.zoomText).prop("numberOfLines", 1).prop("maxFontSizeMultiplier", ZOOM_TEXT_MAX).prop("testID", "canvas-zoom").children(zoomLabel(camera.zoom))),
			zoomButton(t(h, "viewport.zoomIn"), CanvasViewportMessage.ClickedZoomIn(), "plus"),
		)

		const textBar = showsTextBar(props, editing)
			? h.view.key("text-bar").style(s.textBar).children(TextBar(h, { shape: editing, onPress: CanvasViewportMessage.PressedTextBar(), onFormat: (action) => CanvasViewportMessage.PickedTextFormat({ action }) }))
			: null

		return h.view.style({ ...s.root, ...(sketch && !dark ? { backgroundColor: PAPER } : {}) }).children(canvas, draft, zoom, textBar)
	},
})
