import { Pan } from "@effect/ui-native/kit/Pan"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { CommentsEvents } from "../../../../Comments.core.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { AsyncResult } from "effect/reactivity"
import { Camera, fitBounds, stepZoom, toScreen, zoomAt, zoomLabel } from "../../../../canvas/Camera.ts"
import type { Box } from "../../../../canvas/Geometry.ts"
import { boundsOf, connectorEnds, connectorVia, indexScene, isConnector, isHidden, type SceneIndex, type Shape as Layer } from "../../../../canvas/Scene.ts"
import { Button } from "../../../../native/Button.ts"
import { Comments } from "../../../../native/Comments.ts"
import { DescriptionList } from "../../../../native/DescriptionList.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Drawing, Icon, Shape } from "../../../../native/Icon.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { type Theme, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type DesignFile, layerFacts, layerKind, PinnedThread, resolveTokens } from "../../domain/Design.ts"
import { GetFile } from "../../queries/GetFile.ts"
import { SaveThread } from "../commands.ts"

// A page of the file on a phone: a viewer, not an editor. Drag to pan, zoom with the buttons, tap a
// layer to select it. Inspect reads its properties, Layers lists the page's layers, and Comments
// holds the layer's threads: reply, start one, edit, delete or resolve, and @ a collaborator. The
// design itself changes only in the browser.

const Sheets = Schema.Literals(["none", "layers", "inspect", "comments"])

const CanvasMessage = UiSchema.TaggedEnum({
	Resized: { w: Schema.Number, h: Schema.Number },
	StartedPan: { camera: Camera },
	Panned: { dx: Schema.Number, dy: Schema.Number },
	EndedPan: {},
	Moved: { camera: Camera },
	Selected: { id: Schema.NullOr(Schema.String) },
	/** a layer picked from the list: select it and bring it into view */
	Picked: { id: Schema.String, camera: Camera },
	Opened: { sheet: Sheets },
	ClosedSheet: {},
	/** a thread the comments changed: a post, an edit, a delete or a resolve */
	ChangedThread: { request: Schema.String, thread: PinnedThread },
	Saved: { request: Schema.String },
	Failed: { request: Schema.String, reason: Schema.String },
})

const CanvasProps = Schema.Struct({ file: Schema.String, page: Schema.String, node: Schema.NullOr(Schema.String), now: Schema.String })

const CanvasModel = Schema.Struct({
	/** null: the page fitted to the screen */
	camera: Schema.NullOr(Camera),
	/** the camera when a drag began */
	start: Schema.NullOr(Camera),
	size: Schema.Struct({ w: Schema.Number, h: Schema.Number }),
	selected: Schema.NullOr(Schema.String),
	sheet: Sheets,
	outcomes: Schema.Array(Outcome),
})

// before the canvas is measured, and off a device
const fallback = { w: 390, h: 600 }

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.sidebar },
	canvas: { flex: 1, overflow: "hidden" },
	text: { position: "absolute" },
	layer: { position: "absolute" },
	scene: { position: "absolute", top: 0, bottom: 0, start: 0, end: 0 },
	// eslint-disable-next-line no-restricted-syntax -- canvas coordinates: the scene's x runs left to right in any language
	run: { position: "absolute", top: 0, left: 0 },
	clip: { position: "absolute", overflow: "hidden" },
	pin: { position: "absolute", width: 28, height: 28, marginStart: -14, marginTop: -28, alignItems: "center", justifyContent: "center" },
	pinDot: { width: 22, height: 22, borderRadius: 11, borderBottomStartRadius: 2, backgroundColor: t.color.fg, alignItems: "center", justifyContent: "center" },
	pinText: { ...t.type.meta, color: t.color.panel, fontWeight: t.weight.semibold },
	bar: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	zoom: { ...t.type.meta, minWidth: 48, textAlign: "center", color: t.color.muted, fontVariant: ["tabular-nums"] },
	spacer: { flex: 1 },
	selection: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	selectionText: { flex: 1, minWidth: 0 },
	kind: { ...t.type.meta, color: t.color.muted },
	name: { ...t.type.control, color: t.color.fg },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, paddingEnd: t.space.md, borderRadius: t.corner.control },
	rowSelected: { backgroundColor: t.color.selected },
	rowPressed: { backgroundColor: t.color.hover },
	rowLabel: { ...t.type.body, flex: 1, color: t.color.fg },
	rowKind: { ...t.type.meta, color: t.color.faint },
	section: { gap: t.space.sm, paddingBottom: t.space.lg },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

const r1 = (n: number) => Math.round(n * 10) / 10

/** A box with rounded corners, as path data. */
const roundedRect = (b: Box, radius: number) => {
	const r = Math.max(0, Math.min(radius, b.w / 2, b.h / 2))
	const [x, y, w, h] = [r1(b.x), r1(b.y), r1(b.w), r1(b.h)]
	if (r === 0) return `M${x},${y}h${w}v${h}h${-w}Z`
	const q = r1(r)
	return `M${x + q},${y}h${r1(w - 2 * q)}a${q},${q} 0 0 1 ${q},${q}v${r1(h - 2 * q)}a${q},${q} 0 0 1 ${-q},${q}h${r1(2 * q - w)}a${q},${q} 0 0 1 ${-q},${-q}v${r1(2 * q - h)}a${q},${q} 0 0 1 ${q},${-q}Z`
}

const ellipse = (b: Box) => {
	const [rx, ry] = [r1(b.w / 2), r1(b.h / 2)]
	return `M${r1(b.x)},${r1(b.y + b.h / 2)}a${rx},${ry} 0 1,0 ${r1(b.w)},0a${rx},${ry} 0 1,0 ${r1(-b.w)},0Z`
}

/** A layer's outline on screen, as path data, or null for a layer drawn otherwise (text, a group). */
export const layerPath = (index: SceneIndex, layer: Layer, camera: Camera): string | null => {
	const at = (p: { readonly x: number; readonly y: number }) => toScreen(camera, p)
	if (isConnector(layer)) {
		const [a, b] = connectorEnds(index, layer)
		const points = [a, ...(connectorVia(layer) ?? []), b].map(at)
		return points.map((p, i) => `${i === 0 ? "M" : "L"}${r1(p.x)},${r1(p.y)}`).join("")
	}
	if (layer.kind === "draw") {
		const points = (layer.points ?? []).map(([x, y]) => at({ x: layer.x + x, y: layer.y + y }))
		return points.length === 0 ? null : points.map((p, i) => `${i === 0 ? "M" : "L"}${r1(p.x)},${r1(p.y)}`).join("")
	}
	if (layer.kind === "text" || layer.kind === "group") return null
	const tl = at(layer)
	const b = { x: tl.x, y: tl.y, w: layer.w * camera.zoom, h: layer.h * camera.zoom }
	if (layer.kind === "ellipse") return ellipse(b)
	if (layer.kind === "diamond") return `M${r1(b.x + b.w / 2)},${r1(b.y)}L${r1(b.x + b.w)},${r1(b.y + b.h / 2)}L${r1(b.x + b.w / 2)},${r1(b.y + b.h)}L${r1(b.x)},${r1(b.y + b.h / 2)}Z`
	return roundedRect(b, (layer.radius ?? 0) * camera.zoom)
}

const visiblePaint = (paints: Layer["fills"]) => (paints ?? []).find((p) => p.visible !== false)

/** The page's layers drawn by the native SVG views, at the camera. */
const drawLayers = <M>(h: Native.H<M>, t: Theme, index: SceneIndex, layers: ReadonlyArray<Layer>, camera: Camera, size: { readonly w: number; readonly h: number }) => {
	const shapes = layers.flatMap((layer) => {
		const d = layerPath(index, layer, camera)
		if (d === null) return []
		const fill = layer.kind === "image" ? { color: t.color.selected, opacity: 1 } : visiblePaint(layer.fills)
		const line = visiblePaint(layer.strokes)
		const connector = isConnector(layer) || layer.kind === "draw"
		const opacity = layer.opacity ?? 1
		return [Shape(h, {
			key: layer.id,
			d,
			...(fill === undefined || connector ? {} : { fill: fill.color, fillOpacity: (fill.opacity ?? 1) * opacity }),
			...(line === undefined && !connector ? {} : { stroke: line?.color ?? t.color.fg, strokeWidth: Math.max(1, (layer.strokeWidth ?? (connector ? 2 : 1)) * camera.zoom) }),
			...(layer.dash === "dashed" ? { dash: [6, 4] } : layer.dash === "dotted" ? { dash: [1, 4] } : {}),
		})]
	})
	return Drawing(h, { width: size.w, height: size.h }, shapes)
}

/** The outermost frame around `layer` that clips what it holds, if any. */
const clipOf = (index: SceneIndex, layer: Layer): Layer | undefined => {
	let found: Layer | undefined = layer.kind === "frame" && layer.clip === true ? layer : undefined
	for (let p = layer.parent ?? null, depth = 0; p !== null && depth < 20; depth++) {
		const parent = index.byId.get(p)
		if (parent === undefined) break
		if (parent.kind === "frame" && parent.clip === true) found = parent
		p = parent.parent ?? null
	}
	return found
}

/**
 * The layers and their text, in paint order. What a clipping frame holds is drawn in a view the
 * frame's size that hides what spills past its edges, as the browser's canvas does.
 */
const drawScene = <M>(h: Native.H<M>, t: Theme, s: ReturnType<typeof styles>, index: SceneIndex, layers: ReadonlyArray<Layer>, camera: Camera, size: { readonly w: number; readonly h: number }) => {
	const runs: Array<{ clip: Layer | undefined; layers: Array<Layer> }> = []
	for (const layer of layers) {
		const clip = clipOf(index, layer)
		const last = runs[runs.length - 1]
		if (last !== undefined && last.clip?.id === clip?.id) last.layers.push(layer)
		else runs.push({ clip, layers: [layer] })
	}
	return runs.map((run, i) => {
		if (run.clip === undefined) return h.view.key(`run:${i}`).style(s.run).prop("pointerEvents", "none").children(drawLayers(h, t, index, run.layers, camera, size), ...drawText(h, s, run.layers, camera))
		const b = screenBox(camera, boundsOf(index, run.clip))
		const inside = { ...camera, x: camera.x + b.x / camera.zoom, y: camera.y + b.y / camera.zoom }
		// canvas coordinates run left to right in every language
		return h.view.key(`run:${i}`).style({ ...s.clip, left: b.x, top: b.y, width: b.w, height: b.h }).prop("pointerEvents", "none").children(
			drawLayers(h, t, index, run.layers, inside, { w: b.w, h: b.h }),
			...drawText(h, s, run.layers, inside),
		)
	})
}

const drawSelection = <M>(h: Native.H<M>, t: Theme, index: SceneIndex, camera: Camera, size: { readonly w: number; readonly h: number }, selected: Layer | undefined) => {
	if (selected === undefined) return null
	const b = screenBox(camera, boundsOf(index, selected))
	return h.view.key("selection").style({ position: "absolute", left: 0, top: 0 }).prop("pointerEvents", "none").children(
		Drawing(h, { width: size.w, height: size.h }, [Shape(h, { key: "selection", d: roundedRect({ x: b.x - 1, y: b.y - 1, w: b.w + 2, h: b.h + 2 }, 0), stroke: t.color.info, strokeWidth: 2 })]),
	)
}

const screenBox = (camera: Camera, b: Box): Box => {
	const tl = toScreen(camera, b)
	return { x: tl.x, y: tl.y, w: b.w * camera.zoom, h: b.h * camera.zoom }
}

/** Text layers as native text over the drawing, sized by the zoom. */
const drawText = <M>(h: Native.H<M>, s: ReturnType<typeof styles>, layers: ReadonlyArray<Layer>, camera: Camera) =>
	layers.flatMap((layer) => {
		if (layer.kind !== "text" || layer.text === undefined) return []
		const size = (layer.font?.size ?? 14) * camera.zoom
		if (size < 3) return []
		const b = screenBox(camera, layer)
		return [h.text.key(layer.id).style({
			...s.text,
			// canvas coordinates run left to right in every language
			left: b.x,
			top: b.y,
			width: Math.max(b.w, size),
			fontSize: size,
			lineHeight: size * (layer.font?.lineHeight ?? 1.3),
			fontWeight: String(layer.font?.weight ?? 400) as "400",
			textAlign: layer.font?.align ?? "left",
			color: visiblePaint(layer.fills)?.color ?? "#000000",
			opacity: layer.opacity ?? 1,
		}).children(layer.text)]
	})

const depthOf = (index: SceneIndex, layer: Layer) => {
	let depth = 0
	for (let p = layer.parent ?? null; p !== null && depth < 20; p = index.byId.get(p)?.parent ?? null) depth++
	return depth
}

const unresolved = (threads: ReadonlyArray<PinnedThread>, page: string) => threads.filter((t) => t.page === page && t.resolved !== true)

export const CanvasScreen = Native.component({
	name: "DesignCanvas",
	props: CanvasProps,
	model: CanvasModel,
	message: CanvasMessage,
	reads: { theme: themeSource },
	queries: { file: { query: GetFile, args: ({ props }) => ({ id: props.file }) } },
}).make({
	init: ($) => ({ camera: null, start: null, size: fallback, selected: $.props.node, sheet: "none", outcomes: [] }),
	update: {
		Resized: ($, { w, h }) => (w > 0 && h > 0 && (w !== $.model.size.w || h !== $.model.size.h) ? $.evolve({ size: { w, h } }) : $.model),
		StartedPan: ($, { camera }) => $.evolve({ start: camera, camera }),
		Panned: ($, { dx, dy }) => ($.model.start === null ? $.model : $.evolve({ camera: { ...$.model.start, x: $.model.start.x - dx / $.model.start.zoom, y: $.model.start.y - dy / $.model.start.zoom } })),
		EndedPan: ($) => $.evolve({ start: null }),
		Moved: ($, { camera }) => $.evolve({ camera }),
		Selected: ($, { id }) => $.evolve({ selected: id }),
		Picked: ($, { id, camera }) => $.evolve({ selected: id, camera, sheet: "none" }),
		Opened: ($, { sheet }) => $.evolve({ sheet }),
		ClosedSheet: ($) => $.evolve({ sheet: "none" }),
		ChangedThread: ($, { request, thread }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-20), pending(request)] }).run(
				SaveThread.make({ file: $.props.file, thread }).pipe(Command.match({
					onSuccess: () => CanvasMessage.Saved({ request }),
					onFailure: (e) => CanvasMessage.Failed({ request, reason: e._tag === "FileNotFound" ? "This file no longer exists." : "Couldn't save. Check your connection and try again." }),
				})),
			),
		Saved: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		Failed: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
	},
	view: (h, model) => {
		const t = themeOf(h)
		const s = styles(t)
		const result = h.queries.file
		if (AsyncResult.isInitial(result)) return h.view.style(s.screen).children(h.view.style(s.loading).children(Skeleton(h, { shape: "rect", height: 320 }), Skeleton(h, { lines: 2 })))
		if (!AsyncResult.isSuccess(result)) {
			const missing = Option.exists(AsyncResult.error(result), (e) => e._tag === "FileNotFound")
			return h.view.style(s.screen).children(EmptyState(h, missing ? { title: "This file is gone", hint: "It may have been deleted." } : { title: "Couldn't load this file", hint: "Check your connection and try again." }))
		}
		const file: DesignFile = result.value
		const page = file.pages.find((p) => p.id === h.props.page) ?? file.pages[0]
		if (page === undefined) return h.view.style(s.screen).children(EmptyState(h, { title: "This file has no pages" }))
		const layers = resolveTokens(page.shapes, file.colors, "light")
		const index = indexScene(layers)
		const shown = layers.filter((l) => !isHidden(index, l))
		const size = model.size
		const top = index.children.get(null) ?? []
		const pageBox = top.length === 0 ? { x: 0, y: 0, w: size.w, h: size.h } : top.map((l) => boundsOf(index, l)).reduce((a, b) => {
			const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
			return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
		})
		const selected = model.selected === null ? undefined : index.byId.get(model.selected)
		const fitted = fitBounds(pageBox, size, { padding: 24, maxZoom: 1 })
		const camera = model.camera ?? (selected !== undefined && h.props.node === selected.id ? fitBounds(boundsOf(index, selected), size, { padding: 48, maxZoom: 2 }) : fitted)
		const center = { x: size.w / 2, y: size.h / 2 }
		const threads = unresolved(file.threads, page.id)

		// each layer big enough to tap is a button, in paint order, so the one on top takes the tap
		const targets = shown.flatMap((layer) => {
			if (layer.kind === "group" || isConnector(layer)) return []
			const b = screenBox(camera, boundsOf(index, layer))
			if (b.w < 6 || b.h < 6 || b.x > size.w || b.y > size.h || b.x + b.w < 0 || b.y + b.h < 0) return []
			return [Pressable(h, { onPress: CanvasMessage.Selected({ id: layer.id }) })
				.key(`hit:${layer.id}`)
				// canvas coordinates run left to right in every language
				.style({ ...s.layer, left: b.x, top: b.y, width: b.w, height: b.h })
				.prop("role", "button")
				.prop("accessibilityLabel", layer.name)
				.prop("accessibilityState", { selected: layer.id === model.selected })
				.prop("testID", `layer-${layer.id}`)]
		})
		const pins = threads.map((thread) => {
			const p = toScreen(camera, thread)
			const first = thread.comments[0]
			return Pressable(h, { onPress: thread.shape === null ? CanvasMessage.Opened({ sheet: "comments" }) : CanvasMessage.Selected({ id: thread.shape }) })
				.key(`pin:${thread.id}`)
				.style({ ...s.pin, left: p.x, top: p.y })
				.prop("role", "button")
				.prop("accessibilityLabel", `Comment${first === undefined ? "" : ` by ${first.actor.name}: ${first.body}`}`)
				.children(h.view.style(s.pinDot).children(h.text.style(s.pinText).children(String(thread.comments.length))))
		})
		const canvas = Pan(h, {
			onStart: () => CanvasMessage.StartedPan({ camera }),
			onMove: (g) => CanvasMessage.Panned({ dx: g.dx, dy: g.dy }),
			onEnd: () => CanvasMessage.EndedPan(),
			onCancel: () => CanvasMessage.EndedPan(),
		})
			.style(s.canvas)
			.on("layout", ({ layout }) => CanvasMessage.Resized({ w: layout.width, h: layout.height }))
			.prop("accessibilityLabel", page.name)
			.prop("testID", "design-pan")
			.children(
				h.view.key("scene").style(s.scene).prop("testID", "design-canvas").prop("pointerEvents", "none").children(...drawScene(h, t, s, index, shown, camera, size)),
				drawSelection(h, t, index, camera, size, selected),
				...targets,
				...pins,
			)

		const bar = h.view.style(s.bar).children(
			Button(h, { label: "Zoom out", iconOnly: true, emphasis: "ghost", icon: Icon(h, "minus", 18), onPress: CanvasMessage.Moved({ camera: zoomAt(camera, center, stepZoom(camera.zoom, -1)) }) }),
			h.text.style(s.zoom).prop("testID", "zoom").children(zoomLabel(camera.zoom)),
			Button(h, { label: "Zoom in", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 18), onPress: CanvasMessage.Moved({ camera: zoomAt(camera, center, stepZoom(camera.zoom, 1)) }) }),
			Button(h, { label: "Fit", emphasis: "ghost", size: "sm", onPress: CanvasMessage.Moved({ camera: fitted }) }),
			h.view.style(s.spacer),
			Button(h, { label: "Layers", emphasis: "ghost", size: "sm", onPress: CanvasMessage.Opened({ sheet: "layers" }) }),
			Button(h, { label: `Comments${threads.length > 0 ? ` ${threads.length}` : ""}`, emphasis: "ghost", size: "sm", onPress: CanvasMessage.Opened({ sheet: "comments" }) }),
		)
		const selection = selected === undefined
			? null
			: h.view.style(s.selection).children(
				h.view.style(s.selectionText).children(
					h.text.style(s.kind).children(layerKind(selected)),
					h.text.style(s.name).prop("numberOfLines", 1).children(selected.name),
				),
				Button(h, { label: "Inspect", size: "sm", onPress: CanvasMessage.Opened({ sheet: "inspect" }) }),
				Button(h, { label: "Deselect", iconOnly: true, emphasis: "ghost", icon: Icon(h, "close", 16), onPress: CanvasMessage.Selected({ id: null }) }),
			)

		const parent = selected?.parent === undefined || selected.parent === null ? null : (index.byId.get(selected.parent) ?? null)
		const inspect = selected === undefined
			? []
			: layerFacts(selected, parent).map((section) =>
				h.view.key(section.title).style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children(section.title),
					DescriptionList(h, { items: section.facts.map((f) => ({ term: f.term, value: f.value })), label: section.title }),
				))

		const layerRows = layers.map((layer) => {
			const depth = depthOf(index, layer)
			const box = boundsOf(index, layer)
			return Pressable(h, { onPress: CanvasMessage.Picked({ id: layer.id, camera: fitBounds(box, size, { padding: 48, maxZoom: 2 }) }), props: { pressedStyle: s.rowPressed } })
				.key(layer.id)
				.style({ ...s.row, paddingStart: t.space.md + depth * t.space.lg, ...(layer.id === model.selected ? s.rowSelected : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", `${layer.name}, ${layerKind(layer)}`)
				.prop("accessibilityState", { selected: layer.id === model.selected })
				.children(
					h.text.style(s.rowLabel).prop("numberOfLines", 1).children(layer.name),
					h.text.style(s.rowKind).children(layerKind(layer)),
				)
		})

		// the selected layer's threads, or the page's when nothing is selected
		const about = (selected === undefined ? threads : threads.filter((th) => th.shape === selected.id)).filter((th) => th.comments.length > 0)
		const me = { id: file.me.id, name: file.me.name, kind: file.me.kind }
		const box = selected === undefined ? null : boundsOf(index, selected)
		const holding = (comment: string) => file.threads.find((t) => t.comments.some((c) => c.id === comment))
		const saving = (request: string, thread: PinnedThread | undefined) => (thread === undefined ? undefined : CanvasMessage.ChangedThread({ request, thread }))
		// each change the comments ask for becomes the thread to save
		const commented = (event: CommentsEvents) => {
			switch (event._tag) {
				case "RequestedPost": {
					const comment = { id: `c-${event.request}`, actor: me, body: event.body, at: h.props.now, mine: true }
					if (event.thread === null) {
						// a new thread pins to the selected layer's corner, or the top of the page
						return saving(event.request, { id: `t-${event.request}`, page: page.id, x: box === null ? pageBox.x + pageBox.w / 2 : box.x + box.w, y: box === null ? pageBox.y : box.y, shape: selected?.id ?? null, comments: [comment] })
					}
					const thread = file.threads.find((t) => t.id === event.thread)
					return saving(event.request, thread === undefined ? undefined : { ...thread, comments: [...thread.comments, comment] })
				}
				case "RequestedEdit": {
					const thread = holding(event.comment)
					return saving(event.request, thread === undefined ? undefined : { ...thread, comments: thread.comments.map((c) => (c.id === event.comment ? { ...c, body: event.body, edited: true } : c)) })
				}
				case "RequestedDelete": {
					const thread = holding(event.comment)
					return saving(event.request, thread === undefined ? undefined : { ...thread, comments: thread.comments.filter((c) => c.id !== event.comment) })
				}
				case "RequestedResolve": {
					const thread = file.threads.find((t) => t.id === event.thread)
					return saving(`resolve:${event.thread}`, thread === undefined ? undefined : { ...thread, resolved: event.resolved })
				}
				default:
					return undefined
			}
		}

		return h.view.style(s.screen).children(
			canvas,
			selection,
			bar,
			Sheet(h, {
				key: "layers",
				open: model.sheet === "layers",
				title: "Layers",
				description: page.name,
				onOpenChange: (open) => (open ? undefined : CanvasMessage.ClosedSheet()),
				children: h.scroll.children(...layerRows),
			}),
			Sheet(h, {
				key: "inspect",
				open: model.sheet === "inspect" && selected !== undefined,
				title: selected?.name ?? "Inspect",
				description: selected === undefined ? "" : `${layerKind(selected)} · read only`,
				onOpenChange: (open) => (open ? undefined : CanvasMessage.ClosedSheet()),
				children: h.scroll.children(...inspect),
			}),
			Sheet(h, {
				key: "comments",
				open: model.sheet === "comments",
				title: "Comments",
				description: selected === undefined ? page.name : selected.name,
				onOpenChange: (open) => (open ? undefined : CanvasMessage.ClosedSheet()),
				children: h.scroll.keyboardShouldPersistTaps("handled").children(
					Comments(h, {
						key: `comments:${selected?.id ?? page.id}`,
						props: {
							label: `Comments on ${selected?.name ?? page.name}`,
							threads: about,
							me,
							mentionables: file.collaborators.filter((c) => c.id !== me.id).map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
							// reactions aren't kept on a design's threads
							can: ["comment", "resolve"],
							outcomes: model.outcomes,
							now: h.props.now,
							empty: selected === undefined ? "No comments on this page." : "No comments on this layer.",
						},
						onEmit: commented,
					}),
				),
			}),
		)
	},
})
