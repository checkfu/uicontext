import { Image } from "@effect/ui-native/kit/Image"
import { Pan } from "@effect/ui-native/kit/Pan"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Subscription, UiSchema } from "effect/ui"
import * as Renderer from "effect/ui/Renderer"
import { Effect, Option, Schema, Stream } from "effect"
import { type Camera, toScreen, toWorld, zoomLabel } from "../../canvas/Camera.ts"
import { defaultInk, defaultSticky, inkOn, parseHex } from "../../canvas/Color.ts"
import { type Box, boxFromPoints, type Point, union } from "../../canvas/Geometry.ts"
import { sortedStops } from "../../canvas/Paint.ts"
import { pathData } from "../../canvas/Path.ts"
import { GRID_COLOR, GRID_FILL_OPACITY, GRID_LINE_OPACITY, gridPaths } from "../../canvas/LayoutGrid.ts"
import { dropGuide, guideOnScreen } from "../../canvas/Rulers.ts"
import { formatSize } from "../../canvas/Snap.ts"
import { cornersOnScreen, handleAt, handlePoints, pickAt, shapeAt } from "../../canvas/Hit.ts"
import { boundsOf, connectorEnds, connectorVia, indexScene, isConnector, isHidden, isLocked, type SceneIndex, selectionBounds, type Shape, topmost } from "../../canvas/Scene.ts"
import { headPath, inkOutline, inkSize, labelBox, routePath, shapePaths, sketchRoute, stickyHeight } from "../../canvas/Sketch.ts"
import { canEdit, CanvasViewportLogic, CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, previewOf, reduce, showsTextBar, wireOnScreen } from "../../canvas/Viewport.core.ts"
import { labels } from "../../locale/labels.ts"
import { viewportLabels } from "../../locale/en/viewport.ts"
import { Drawing, Icon, Shape as Path } from "../Icon.ts"
import { alpha, type Theme, themed, themeOf, pressFeedback } from "../Theme.ts"
import { TextBar } from "./TextBar.ts"

const { t } = labels(viewportLabels)

// The canvas on a phone or a tablet: the browser's rules (../../canvas/Viewport.core.ts) with a
// finger's input and native drawing. A press finds what it lands on with the scene's own hit-testing
// (../../canvas/Hit.ts), so a tap selects, a drag moves, a handle resizes or turns, and each tool
// draws exactly as in the browser. A drag that starts on empty canvas pans, as a phone expects, and
// so does a drag with two fingers anywhere, dropping what one finger started. Pinching zooms about
// the fingers when the app turns on W3C pointer events, which tell the fingers apart
// (`RCTSetDispatchW3CPointerEvents` on iOS, `ReactFeatureFlags.dispatchPointerEvents` on Android);
// the zoom buttons step the zoom everywhere. Shapes draw in world units on one layer that the camera moves and
// scales; handles, guides and cursors draw over it at screen size.

const NativeMessage = UiSchema.TaggedEnum({
	MeasuredOrigin: { x: Schema.Number, y: Schema.Number },
	/** a moment after a new size: a screen sliding in has come to rest, so its place on screen is final */
	SettledLayout: {},
	/** the finger in press `n` stayed down and still long enough to open the menu */
	HeldPointer: { n: Schema.Number },
	/** the touch moved with this many fingers down */
	MovedFingers: { x: Schema.Number, y: Schema.Number, target: Schema.NullOr(Schema.String), fingers: Schema.Number },
	/** a finger's own pointer went down, moved or lifted, in screen points: two make a pinch */
	MovedTouchPointer: { id: Schema.Number, x: Schema.Number, y: Schema.Number, down: Schema.Boolean },
})

type Finger = { readonly id: number; readonly x: number; readonly y: number }

/** How long a finger stays down, and how far it may wander, to open the menu. */
const HOLD_MS = 450
const HOLD_SLOP = 10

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
// a whiteboard is paper: its colors were picked on white, so it stays light in dark mode too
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
	zoomText: { ...t.type.meta, minWidth: 44, textAlign: "center", color: t.color.fg, fontVariant: ["tabular-nums"] },
	gapLabel: { position: "absolute", width: 56, marginStart: -28, marginTop: -9, alignItems: "center" },
	gapText: { ...t.type.meta, fontVariant: ["tabular-nums"], paddingHorizontal: t.space.xxs, borderRadius: t.corner.tag, overflow: "hidden", color: "#ffffff", backgroundColor: t.color.danger },
	cursorName: { ...t.type.meta, marginStart: 12, marginTop: -2, paddingHorizontal: t.space.xs, borderRadius: t.corner.tag, color: "#ffffff", overflow: "hidden" },
	review: {
		position: "absolute", width: REVIEW_WIDTH, flexDirection: "row", gap: t.space.xxs, padding: t.space.xxs,
		borderRadius: t.corner.control, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line, ...t.shadow.raised,
	},
	reviewButton: { flex: 1, minHeight: 32, alignItems: "center", justifyContent: "center", borderRadius: t.corner.tag },
	reviewPressed: { opacity: 0.7 },
	reviewText: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.medium },
	pin: { position: "absolute", width: 28, height: 28, marginStart: -14, marginTop: -28, alignItems: "center", justifyContent: "center" },
	pinDot: { width: 24, height: 24, borderRadius: 12, borderBottomStartRadius: 2, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: t.color.panel },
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

/** A paint as a color native reads, its opacity folded in; null when there is none to show. */
const paint = (paints: Shape["fills"]): string | null => {
	const p = (paints ?? []).filter((x) => x.visible !== false).at(-1)
	return p === undefined ? null : rgba(p.color, p.opacity ?? 1)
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
		return {
			type: "linear-gradient",
			direction: { type: "angle", value: p.gradient?.angle ?? 180 },
			colorStops: stops.map((x) => ({ color: processed(x.color, o), position: `${Math.round(x.at * 1000) / 10}%` })),
		}
	}
	return { backgroundColor: "transparent", backgroundImage: [...shown].reverse().map(image) }
}

const dashOf = (s: Shape, width: number) => (s.dash === "dashed" ? [width * 3, width * 2.5] : s.dash === "dotted" ? [0.1, width * 2.2] : undefined)

const polyline = (points: ReadonlyArray<Point>) => points.map((p, i) => `${i === 0 ? "M" : "L"}${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`).join("")

// the view's helper carries the native message too, so the drawing helpers take the whole union
type H = Native.H<CanvasViewportMessage | typeof NativeMessage.Type>
type Node = Native.NoTextInput<CanvasViewportMessage | typeof NativeMessage.Type>

/** A shape and what it holds, placed in the layer whose top left is the world point `o`, as the browser nests them. */
const drawShape = (h: H, index: SceneIndex, s: Shape, o: Point, sketch: boolean, editing: string | null): ReadonlyArray<Node> => {
	if (s.hidden === true) return []
	const width = s.strokeWidth ?? (isConnector(s) || s.kind === "draw" ? 2 : 1)
	const ink = paint(s.strokes)
	const fill = paint(s.fills)
	const dash = dashOf(s, width)
	const turn: Native.ViewStyle = (s.rotation ?? 0) === 0 || isConnector(s) ? {} : { transform: [{ rotate: `${s.rotation ?? 0}deg` }] }
	// canvas coordinates: x runs left to right in any language
	const place = (b: Box, extra: Native.ViewStyle = {}): Native.ViewStyle =>
		({ position: "absolute", left: b.x - o.x, top: b.y - o.y, width: b.w, height: b.h, opacity: s.opacity ?? 1, ...extra })
	const kids = (index.children.get(s.id) ?? []).flatMap((k) => drawShape(h, index, k, s, sketch, editing))
	if (isConnector(s)) {
		const [a, b] = connectorEnds(index, s)
		const via = connectorVia(s)
		const path = routePath(a, b, s.route, via)
		const color = ink ?? defaultInk
		const heads = [headPath(s.startHead ?? "none", path.after, a, width), headPath(s.endHead ?? (s.kind === "arrow" ? "arrow" : "none"), path.before, b, width)].filter((x) => x.d !== "")
		const area = union([a, b, ...(via ?? [])].map((p) => boxFromPoints(p, p)))!
		const box = { x: area.x - PAD * 4, y: area.y - PAD * 4, w: area.w + PAD * 8, h: area.h + PAD * 8 }
		const text = editing === s.id ? "" : (s.text ?? "")
		const size = s.font?.size ?? 16
		const label = text === "" ? null : labelBox(text, size)
		return [h.view.key(s.id).style(place(box)).prop("testID", `shape-${s.id}`).children(
			Drawing(h, { width: box.w, height: box.h, origin: { x: box.x, y: box.y } }, [
				Path(h, { key: "line", d: sketch ? sketchRoute(s.id, a, b, s.route, 1, via) : path.d, stroke: color, strokeWidth: width, ...(dash === undefined ? {} : { dash }) }),
				...heads.map((head, i) => Path(h, { key: `head${i}`, d: head.d, stroke: color, strokeWidth: width, ...(head.filled ? { fill: color } : {}) })),
			]),
			label === null
				? null
				: h.view.style({ position: "absolute", left: path.mid.x - label.w / 2 - box.x, top: path.mid.y - label.h / 2 - box.y, width: label.w, height: label.h, justifyContent: "center" }).children(
					h.text.style({ fontSize: size, lineHeight: size * 1.25, color, textAlign: "center" }).children(text),
				),
		)]
	}
	switch (s.kind) {
		case "draw": {
			const color = ink ?? defaultInk
			const points = s.points ?? []
			const outline = sketch && s.highlight !== true
			const d = outline ? inkOutline(points, inkSize(width)) : polyline(points.map(([x, y]) => ({ x, y })))
			const pad = width * 2 + PAD
			return [h.view.key(s.id).style(place({ x: s.x - pad, y: s.y - pad, w: s.w + pad * 2, h: s.h + pad * 2 }, turn)).prop("testID", `shape-${s.id}`).children(
				Drawing(h, { width: s.w + pad * 2, height: s.h + pad * 2, origin: { x: -pad, y: -pad } }, [
					outline ? Path(h, { key: "ink", d, fill: color }) : Path(h, { key: "ink", d, stroke: color, strokeWidth: s.highlight === true ? width * 4 : width }),
				]),
			)]
		}
		case "path": {
			if (s.path === undefined) break
			const pad = width + PAD
			const area = s.path.closed ? fill : null
			return [h.view.key(s.id).style(place({ x: s.x - pad, y: s.y - pad, w: s.w + pad * 2, h: s.h + pad * 2 }, turn)).prop("testID", `shape-${s.id}`).children(
				Drawing(h, { width: s.w + pad * 2, height: s.h + pad * 2, origin: { x: -pad, y: -pad } }, [
					Path(h, { key: "vector", d: pathData(s.path), ...(area === null ? {} : { fill: area }), ...(ink === null || width <= 0 ? {} : { stroke: ink, strokeWidth: width }) }),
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
				return [h.view.key(s.id).style(place({ x: s.x - PAD, y: s.y - PAD, w: s.w + PAD * 2, h: s.h + PAD * 2 }, turn)).prop("testID", `shape-${s.id}`).children(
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
			return [h.view.key(s.id).style(place(s, turn)).prop("testID", `shape-${s.id}`).children(
				editing === s.id
					? null
					: h.text.style({
						fontSize: size, lineHeight: size * (font?.lineHeight ?? 1.4), letterSpacing: font?.letterSpacing ?? 0,
						fontWeight: String(Math.round((font?.weight ?? 400) / 100) * 100) as "400", textAlign: font?.align ?? "left", color: fill ?? defaultInk, ...typeOf(font, themeOf(h)),
					}).children(s.text ?? ""),
			)]
		}
		case "sticky": {
			const size = s.font?.size ?? 18
			const height = Math.max(s.h, stickyHeight(s, s.text ?? ""))
			return [h.view.key(s.id).style(place({ ...s, h: height }, {
				...turn, backgroundColor: fill ?? defaultSticky, borderRadius: 2, padding: 16, justifyContent: "center",
				shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 2,
			})).prop("testID", `shape-${s.id}`).children(
				editing === s.id ? null : h.text.style({ fontSize: size, lineHeight: size * (s.font?.lineHeight ?? 1.35), color: inkOn((s.fills ?? []).at(-1)?.color ?? defaultSticky), textAlign: "center" }).children(s.text ?? ""),
			)]
		}
		default:
			break
	}
	// frames, groups, components, instances, images and a design's boxes: a view, holding its children
	const look: Native.ViewStyle = s.kind === "group"
		? {}
		: {
			...(fill === null ? (s.kind === "image" ? { backgroundColor: "#E7E5E4" } : {}) : { backgroundColor: fill }),
			...gradientOf(s.fills),
			...(ink === null ? {} : { borderWidth: width, borderColor: ink, ...(s.dash !== undefined && s.dash !== "solid" ? { borderStyle: s.dash } : {}) }),
			borderRadius: s.radius ?? 0,
			...(s.clip === true || s.kind === "image" ? { overflow: "hidden" } : {}),
		}
	// an image fills its box, cropped to it
	const picture = s.kind === "image" && s.src !== undefined ? Image(h, { source: s.src, resizeMode: "cover" }).key("picture").style({ position: "absolute", top: 0, left: 0, width: s.w, height: s.h }) : null
	return [h.view.key(s.id).style(place(s, { ...turn, ...look })).prop("testID", `shape-${s.id}`).children(picture, ...kids)]
}

/** A closed outline through screen points. */
const outlineOf = (points: ReadonlyArray<Point>) => `${polyline(points)}Z`

/** Layers an agent proposed that still wait for Keep or Discard. */
const proposedShapes = (props: CanvasViewportProps, live: SceneIndex) =>
	canEdit(props) ? (props.proposals ?? []).flatMap((id) => { const s = live.byId.get(id); return s === undefined ? [] : [s] }) : []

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
	const editable = canEdit(props) && props.tool === "select"
	const ids = selection.filter((id) => !isLocked(index, index.byId.get(id)!))
	const single = ids.length === 1 ? live.byId.get(ids[0]!) : undefined
	const box = single !== undefined && !isConnector(single) ? { x: single.x, y: single.y, w: single.w, h: single.h } : selectionBounds(live, ids)
	if (editable && box !== null && ids.length > 0 && g._tag !== "Moving" && g._tag !== "PathEditing") {
		const rotation = single !== undefined && !isConnector(single) ? (single.rotation ?? 0) : 0
		const at = handlePoints(camera, box, rotation)
		for (const name of ["nw", "ne", "se", "sw"] as const) {
			const p = at[name]
			paths.push(Path(h, { key: `handle-${name}`, d: `M${p.x - 5},${p.y - 5}h10v10h-10Z`, fill: theme.color.panel, stroke: accent, strokeWidth: 1.5 }))
		}
	}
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
		const color = g._tag === "Lasering" ? theme.color.danger : (props.drawStyle?.stroke ?? defaultInk)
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
		/** the press that may become a long press, and how many presses there have been */
		held: Schema.NullOr(Schema.Struct({ x: Schema.Number, y: Schema.Number, target: Schema.NullOr(Schema.String), n: Schema.Number })),
		presses: Schema.Number,
		/** fingers down at the last move */
		fingers: Schema.Number,
		/** each finger's pointer while it's down, in screen points */
		touches: Schema.Array(Schema.Struct({ id: Schema.Number, x: Schema.Number, y: Schema.Number })),
	}),
}).make({
	init: () => ({ origin: { x: 0, y: 0 }, held: null, presses: 0, fingers: 0, touches: [] }),
	subscriptions: ($) => {
		const held = $.model.held
		return [
			$.model.size.w > 0 && Subscription.make("CanvasViewport.settle", `${$.model.size.w}x${$.model.size.h}`, () => Stream.fromEffect(Effect.as(Effect.sleep("500 millis"), NativeMessage.SettledLayout()))),
			held !== null && Subscription.make("CanvasViewport.hold", String(held.n), () => Stream.fromEffect(Effect.as(Effect.sleep(`${HOLD_MS} millis`), NativeMessage.HeldPointer({ n: held.n }))))]
	},
	update: {
		// the logic has the press; a finger that stays put opens the menu instead
		PressedPointer: ($, { x, y, target }) => $.evolve({ held: { x, y, target, n: $.model.presses + 1 }, presses: (n) => n + 1 }),
		MovedPointer: ($, { x, y }) => {
			const held = $.model.held
			return held === null || Math.hypot(x - held.x, y - held.y) <= HOLD_SLOP ? $.model : $.evolve({ held: null })
		},
		ReleasedPointer: ($) => ($.model.held === null && $.model.fingers === 0 ? $.model : $.evolve({ held: null, fingers: 0 })),
		MovedFingers: ($, { x, y, target, fingers }) => {
			const m = $.model
			const at = { x: x - m.origin.x, y: y - m.origin.y }
			// a pinch moves the camera itself
			if (m.touches.length >= 2) return m.fingers === fingers ? m : $.evolve({ fingers })
			const one = CanvasViewportMessage.MovedPointer({ ...at, target, pressed: true, shift: false, alt: false, mod: false })
			if (fingers < 2 && m.fingers < 2) {
				const moved = reduce($.props, m, one)
				const held = m.held === null || Math.hypot(x - m.held.x, y - m.held.y) <= HOLD_SLOP ? m.held : null
				return $.set({ ...m, ...moved.model, held, fingers }).emit(...moved.events)
			}
			// two fingers pan: what one finger was doing stops, and the camera follows from here. A finger
			// joining or lifting moves the point the touch reports, so the pan starts again from it
			if (fingers !== m.fingers) {
				const stopped = reduce($.props, m, CanvasViewportMessage.CancelledPointer()).model
				const panning = reduce($.props, stopped, CanvasViewportMessage.PressedPointer({ ...at, button: 1, clicks: 1, target: null, handle: null, label: false, shift: false, alt: false, mod: false }))
				return $.set({ ...m, ...panning.model, held: null, fingers })
			}
			const moved = reduce($.props, m, one)
			return $.set({ ...m, ...moved.model, fingers }).emit(...moved.events)
		},
		MovedTouchPointer: ($, { id, x, y, down }) => {
			const m = $.model
			const was = m.touches.find((f) => f.id === id)
			if (!down) return was === undefined ? m : $.evolve({ touches: m.touches.filter((f) => f.id !== id) })
			const touches: ReadonlyArray<Finger> = was === undefined ? [...m.touches, { id, x, y }] : m.touches.map((f) => (f.id === id ? { id, x, y } : f))
			if (was === undefined || touches.length < 2) return $.evolve({ touches })
			// the first two fingers: how far apart they are now against before, and where their middle went
			const [a0, b0] = [m.touches[0]!, m.touches[1]!]
			const [a1, b1] = [touches[0]!, touches[1]!]
			const before = Math.hypot(a0.x - b0.x, a0.y - b0.y)
			const after = Math.hypot(a1.x - b1.x, a1.y - b1.y)
			if (before < 1 || after < 1) return $.evolve({ touches })
			const mid0 = { x: (a0.x + b0.x) / 2 - m.origin.x, y: (a0.y + b0.y) / 2 - m.origin.y }
			const mid1 = { x: (a1.x + b1.x) / 2 - m.origin.x, y: (a1.y + b1.y) / 2 - m.origin.y }
			const pinched = reduce($.props, m, CanvasViewportMessage.PinchedViewport({ ...mid0, scale: after / before, dx: mid1.x - mid0.x, dy: mid1.y - mid0.y }))
			return $.set({ ...m, ...pinched.model, held: null, touches }).emit(...pinched.events)
		},
		CancelledPointer: ($) => ($.model.held === null ? $.model : $.evolve({ held: null })),
		HeldPointer: ($, { n }) => {
			const held = $.model.held
			const g = $.model.gesture._tag
			if (held === null || held.n !== n || $.props.tool !== "select" || (g !== "Moving" && g !== "Panning" && g !== "Marquee")) return $.model
			// the press stops being a drag, and the menu opens for what's under it
			const still = reduce($.props, $.model, CanvasViewportMessage.CancelledPointer())
			const opened = reduce($.props, still.model, CanvasViewportMessage.OpenedMenu({ target: held.target, mod: false }))
			return $.set({ ...$.model, ...opened.model, held: null }).emit(...opened.events)
		},
		// the logic keeps the size; the screen position is the host's to find
		MeasuredViewport: ($) => $.run(MeasureOrigin.make()),
		// the size alone doesn't tell when a screen stops sliding in, or moves later: measure again
		SettledLayout: ($) => $.run(MeasureOrigin.make()),
		PickedTextFormat: ($) => ($.model.editing === null ? $.model : $.run(FocusDraft.make())),
		MeasuredOrigin: ($, { x, y }) => (x === $.model.origin.x && y === $.model.origin.y ? $.model : $.evolve({ origin: { x, y } })),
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
		const local = (x: number, y: number) => ({ x: x - model.origin.x, y: y - model.origin.y })

		const top = (index.children.get(null) ?? [])
		const named = top.filter((f) => (f.kind === "frame" || f.kind === "component") && f.hidden !== true)
		const nameAt = (p: Point): string | null => {
			for (const f of [...named].reverse()) {
				const at = toScreen(camera, live.byId.get(f.id) ?? f)
				if (p.x >= at.x && p.x <= at.x + Math.max(40, f.w * camera.zoom) && p.y >= at.y - 22 && p.y < at.y) return f.id
			}
			return null
		}

		// what a finger lands on: a handle of the selection, a frame's name, else a shape; nothing under it pans
		const pressed = (x0: number, y0: number) => {
			const p = local(x0, y0)
			const world = toWorld(camera, p)
			const ids = topmost(index, props.selection).filter((id) => index.byId.has(id) && !isLocked(index, index.byId.get(id)!))
			const single = ids.length === 1 ? index.byId.get(ids[0]!) : undefined
			const box = single !== undefined && !isConnector(single) ? { x: single.x, y: single.y, w: single.w, h: single.h } : selectionBounds(index, ids)
			const editingPath = model.gesture._tag === "PathEditing"
			const handle = props.tool === "select" && canEdit(props) && box !== null && !editingPath
				? handleAt(camera, box, single !== undefined && !isConnector(single) ? (single.rotation ?? 0) : 0, p, { resizable: true, rotatable: ids.length === 1, reach: HANDLE_REACH })
				: null
			// a frame's name, over its top left corner, picks the frame
			const named = props.tool === "select" && handle === null ? nameAt(p) : null
			if (named !== null) return CanvasViewportMessage.PressedPointer({ ...p, button: 0, clicks: 1, target: named, handle: null, label: true, shift: false, alt: false, mod: false })
			const target = shapeAt(index, world, { zoom: camera.zoom, slop: FINGER_SLOP })
			const empty = props.tool === "select" && handle === null && pickAt(index, world, { zoom: camera.zoom, slop: FINGER_SLOP, scope: model.scope }) === null
			// a finger has no double-click: a tap on the selected path opens its nodes
			const again = !editingPath && single?.kind === "path" && target === single.id
			return CanvasViewportMessage.PressedPointer({
				...p, button: empty && !editingPath ? 1 : 0, clicks: again ? 2 : 1, target, handle, label: false, shift: false, alt: false, mod: false,
			})
		}
		const targetAt = (x: number, y: number) => shapeAt(index, toWorld(camera, local(x, y)), { zoom: camera.zoom, slop: FINGER_SLOP })

		const shapes = top.flatMap((shape) => drawShape(h, live, live.byId.get(shape.id) ?? shape, { x: 0, y: 0 }, sketch, model.editing))
		const names = named.map((f) => {
			const p = toScreen(camera, live.byId.get(f.id) ?? f)
			// on a whiteboard's paper the name reads in a paper-side gray, whatever the theme
			return h.text.key(`name-${f.id}`).style({ ...s.frameName, ...(sketch ? { color: PAPER_INK } : {}), left: p.x, top: p.y - 18, maxWidth: Math.max(40, f.w * camera.zoom) }).prop("numberOfLines", 1).children(f.name)
		})
		// each equal gap or matched size, with its number at the middle of its line
		const gesture = model.gesture
		const gapLabels = (gesture._tag === "Moving" || gesture._tag === "Resizing" ? [...gesture.gaps, ...gesture.hints] : []).map((gap, i) => {
			const mid = toScreen(camera, gap.axis === "x" ? { x: (gap.from + gap.to) / 2, y: gap.at } : { x: gap.at, y: (gap.from + gap.to) / 2 })
			return h.view.key(`gap-label-${i}`).style({ ...s.gapLabel, left: mid.x, top: mid.y }).children(h.text.style(s.gapText).children(formatSize(gap.size)))
		})
		const cursors = (props.peers ?? []).flatMap((peer) => {
			if (peer.cursor === undefined || peer.cursor === null) return []
			const p = toScreen(camera, peer.cursor)
			return [h.view.key(`cursor-${peer.id}`).style({ position: "absolute", left: p.x, top: p.y, width: 200, alignItems: "flex-start" }).prop("pointerEvents", "none").prop("testID", `cursor-${peer.id}`).children(
				Drawing(h, { width: 16, height: 18 }, [Path(h, { key: "arrow", d: "M1,1L1,15L5,11L8,17L10,16L7,10L13,10Z", fill: peer.color, stroke: "#ffffff", strokeWidth: 1 })]),
				h.text.style({ ...s.cursorName, backgroundColor: peer.color }).prop("numberOfLines", 1).children(peer.name),
			)]
		})
		const pins = (props.pins ?? []).map((pin) => {
			const p = toScreen(camera, pin)
			const active = props.activePin === pin.id
			return Pressable(h, { onPress: CanvasViewportMessage.ClickedPin({ id: pin.id }), props: { hitSlop: 8 } })
				.key(`pin-${pin.id}`)
				.style({ ...s.pin, left: p.x, top: p.y, ...(pin.resolved === true ? { opacity: 0.5 } : {}) })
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
						...(editing.kind === "text" ? { fontWeight: String(Math.round((editing.font?.weight ?? 400) / 100) * 100) as "400", color: paint(editing.fills) ?? defaultInk, ...typeOf(editing.font, theme) } : {}),
					})
					.value(model.draft)
					.prop("multiline", true)
					.prop("autoFocus", true)
					.prop("accessibilityLabel", editing.kind === "sticky" ? t(h, "viewport.noteText") : t(h, "viewport.text"))
					.prop("testID", "canvas-draft")
					.on("input", ({ value }) => CanvasViewportMessage.UpdatedDraft({ text: value }))
					.on("blur", CanvasViewportMessage.FinishedDraft())
			})()

		const canvas = Pan(h, {
			onStart: (g) => pressed(g.x0, g.y0),
			onMove: (g) => NativeMessage.MovedFingers({ x: g.moveX, y: g.moveY, target: targetAt(g.moveX, g.moveY), fingers: g.numberActiveTouches }),
			onEnd: (g) => CanvasViewportMessage.ReleasedPointer({ ...local(g.moveX, g.moveY), target: targetAt(g.moveX, g.moveY), shift: false, alt: false, mod: false }),
			onCancel: CanvasViewportMessage.CancelledPointer(),
			props: { threshold: 0 },
		})
			.ref(Root)
			.on("pointerDown", (p) => (p.pointerType === "touch" ? NativeMessage.MovedTouchPointer({ id: p.pointerId, x: p.pageX, y: p.pageY, down: true }) : undefined))
			.on("pointerMove", (p) => (p.pointerType === "touch" && model.touches.some((f) => f.id === p.pointerId) ? NativeMessage.MovedTouchPointer({ id: p.pointerId, x: p.pageX, y: p.pageY, down: true }) : undefined))
			.on("pointerUp", (p) => NativeMessage.MovedTouchPointer({ id: p.pointerId, x: p.pageX, y: p.pageY, down: false }))
			.on("pointerCancel", (p) => NativeMessage.MovedTouchPointer({ id: p.pointerId, x: p.pageX, y: p.pageY, down: false }))
			.style(s.fill)
			.on("layout", ({ layout }) => CanvasViewportMessage.MeasuredViewport({ w: layout.width, h: layout.height }))
			.prop("accessibilityLabel", props.label)
			.prop("testID", "canvas")
			.children(
				h.view.key("world").style(cameraTransform(camera)).prop("pointerEvents", "none").prop("testID", "canvas-world").children(...shapes),
				h.view.key("overlay").style(s.fill).prop("pointerEvents", "none").children(overlay(h, theme, props, model, index, live), ...names, ...gapLabels, ...cursors),
				...pins,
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
				.style(s.zoomButton)
				.prop("role", "button")
				// the zoom it shows, then what a press does
				.prop("accessibilityLabel", `${zoomLabel(camera.zoom)}, ${t(h, "viewport.zoomToFit")}`)
				.children(h.text.style(s.zoomText).prop("testID", "canvas-zoom").children(zoomLabel(camera.zoom))),
			zoomButton(t(h, "viewport.zoomIn"), CanvasViewportMessage.ClickedZoomIn(), "plus"),
		)

		const textBar = showsTextBar(props, editing)
			? h.view.key("text-bar").style(s.textBar).children(TextBar(h, { shape: editing, onPress: CanvasViewportMessage.PressedTextBar(), onFormat: (action) => CanvasViewportMessage.PickedTextFormat({ action }) }))
			: null

		return h.view.style({ ...s.root, ...(sketch ? { backgroundColor: PAPER } : {}) }).children(canvas, draft, zoom, textBar)
	},
})
