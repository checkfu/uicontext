import { TestDevice } from "@effect/ui-native/testing"
import { Locator, Play, Scene } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { type Camera, toScreen } from "../../src/canvas/Camera.ts"
import type { Shape } from "../../src/canvas/Scene.ts"
import { type CanvasViewportProps, defaultFont } from "../../src/canvas/Viewport.core.ts"
import { CanvasViewport } from "../../src/native/canvas/Viewport.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import { role, run } from "./native.ts"

// The canvas on a phone: the browser's rules with a finger. A tap selects what the scene's own
// hit-testing finds, a drag moves it, a handle resizes it, and a drag on empty canvas pans.

const rect = (id: string, x: number, y: number, w: number, h: number, extra: Partial<Shape> = {}): Shape => ({ id, kind: "rect", name: id, parent: null, x, y, w, h, ...extra })

const props: CanvasViewportProps = {
	label: "Home",
	shapes: [rect("a", 0, 0, 100, 100, { fills: [{ id: "f", color: "#5B5BD6" }] }), rect("b", 300, 300, 100, 100)],
	selection: [],
	tool: "select",
}

const canvas = Locator.testId("canvas")
const touch = (x: number, y: number, dx = 0, dy = 0) => ({ x0: x, y0: y, moveX: x + dx, moveY: y + dy, dx, dy, vx: 0, vy: 0, numberActiveTouches: 1 })

const start = (p: CanvasViewportProps) =>
	Effect.gen(function* () {
		const play = yield* Play.make(CanvasViewport, p)
		yield* play.fire(canvas, "layout", { layout: { x: 0, y: 0, width: 400, height: 600 } })
		const moved = play.root.emitted.filter((e) => e._tag === "RequestedMoveCamera").at(-1)
		const camera = (moved?._tag === "RequestedMoveCamera" ? moved.camera : { x: 0, y: 0, zoom: 1 }) as Camera
		return { play, at: (x: number, y: number) => toScreen(camera, { x, y }), camera }
	})

describe("canvas on native", () => {
	it("draws each shape, fits them in view, and names itself", () =>
		run(
			Effect.gen(function* () {
				const { play, camera } = yield* start(props)
				yield* play.expect(Locator.testId("shape-a")).toExist()
				yield* play.expect(Locator.testId("shape-b")).toExist()
				expect(camera.zoom).toBeLessThan(1)
				yield* play.expect(role("button", { name: "Zoom in" })).toExist()
			}),
		))

	it("draws a layer's text at its own size, whatever text size the reader picked", () =>
		run(
			Effect.gen(function* () {
				const frame: Shape = { id: "f", kind: "frame", name: "Cover", parent: null, x: 0, y: 0, w: 300, h: 200 }
				const words: Shape = { id: "t", kind: "text", name: "Title", parent: "f", x: 20, y: 20, w: 200, h: 40, text: "Habit app", font: { ...defaultFont, size: 32 } }
				const note: Shape = { id: "n", kind: "sticky", name: "Note", parent: null, x: 400, y: 0, w: 160, h: 160, text: "Ship it" }
				const { play } = yield* start({ ...props, shapes: [frame, words, note] })
				for (const text of ["Habit app", "Ship it", "Cover"]) expect(play.root.get(Locator.text(text)).props?.["allowFontScaling"]).toBe(false)
			}),
		))

	it("selects what a tap lands on, and nothing on empty canvas", () =>
		run(
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				device.setMeasure(() => ({ x: 0, y: 0, width: 400, height: 600 }))
				const { play, at } = yield* start(props)
				const p = at(50, 50)
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "panEnd", touch(p.x, p.y))
				expect(play.root.emitted.filter((e) => e._tag === "RequestedSelect").at(-1)).toMatchObject({ ids: ["a"] })
			}),
		))

	it("finds its place on screen again once a screen sliding in comes to rest", () =>
		run(
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				// mid-slide, the canvas is still off to the right
				device.setMeasure(() => ({ x: 400, y: 100, width: 400, height: 600 }))
				const { play, at } = yield* start(props)
				device.setMeasure(() => ({ x: 0, y: 0, width: 400, height: 600 }))
				yield* Effect.sleep("600 millis")
				const p = at(50, 50)
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "panEnd", touch(p.x, p.y))
				expect(play.root.emitted.filter((e) => e._tag === "RequestedSelect").at(-1)).toMatchObject({ ids: ["a"] })
			}),
		))

	it("moves the shape a drag starts on, by the world distance", () =>
		run(
			Effect.gen(function* () {
				const { play, at, camera } = yield* start({ ...props, selection: ["a"] })
				const p = at(50, 50)
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "pan", touch(p.x, p.y, 40, 0))
				yield* play.fire(canvas, "panEnd", touch(p.x, p.y, 40, 0))
				const change = play.root.emitted.find((e) => e._tag === "RequestedChange")
				expect(change?._tag === "RequestedChange" && change.changes[0]?._tag === "Patch" ? change.changes[0].patches[0] : null).toMatchObject({ id: "a", patch: { x: Math.round(40 / camera.zoom) } })
			}),
		))

	it("moves a thin layer a drag starts inside, not resizing it from an edge", () =>
		run(
			Effect.gen(function* () {
				const thin = { ...props, shapes: [...props.shapes, rect("t", 0, 200, 300, 12)], selection: ["t"] }
				const { play, at, camera } = yield* start(thin)
				const p = at(150, 206)
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "pan", touch(p.x, p.y, 0, 40))
				yield* play.fire(canvas, "panEnd", touch(p.x, p.y, 0, 40))
				const change = play.root.emitted.find((e) => e._tag === "RequestedChange")
				expect(change?._tag === "RequestedChange" && change.changes[0]?._tag === "Patch" ? change.changes[0].patches[0] : null).toMatchObject({ id: "t", patch: { y: 200 + Math.round(40 / camera.zoom) } })
			}),
		))

	it("resizes from a corner handle a finger's reach away", () =>
		run(
			Effect.gen(function* () {
				const { play, at, camera } = yield* start({ ...props, selection: ["a"] })
				const corner = at(100, 100)
				// a finger lands near the handle, not on it
				yield* play.fire(canvas, "panStart", touch(corner.x + 10, corner.y + 10))
				yield* play.fire(canvas, "pan", touch(corner.x + 10, corner.y + 10, 30, 30))
				yield* play.fire(canvas, "panEnd", touch(corner.x + 10, corner.y + 10, 30, 30))
				const change = play.root.emitted.find((e) => e._tag === "RequestedChange")
				const patch = change?._tag === "RequestedChange" && change.changes[0]?._tag === "Patch" ? change.changes[0].patches[0]?.patch : undefined
				expect(patch?.w).toBeCloseTo(100 + 30 / camera.zoom, 0)
			}),
		))

	it("drags an auto-layout frame's padding by its pill, snapping to the gap", () =>
		run(
			Effect.gen(function* () {
				const row: Shape = { ...rect("row", 0, 0, 300, 100), kind: "frame", layout: { direction: "row", gap: 24, padding: [8, 8, 8, 8], alignX: "start", alignY: "start" } }
				const { play, at, camera } = yield* start({ ...props, shapes: [row, rect("k", 8, 8, 50, 50, { parent: "row" })], selection: ["row"] })
				// the top padding's pill sits in its middle, at y = 4
				const pill = at(150, 4)
				const dy = Math.round(15 * camera.zoom)
				yield* play.fire(canvas, "panStart", touch(pill.x, pill.y))
				yield* play.fire(canvas, "pan", touch(pill.x, pill.y, 0, dy))
				yield* play.expect(Locator.text("Padding 24", { exact: true })).toExist()
				yield* play.fire(canvas, "panEnd", touch(pill.x, pill.y, 0, dy))
				const change = play.root.emitted.find((e) => e._tag === "RequestedChange")
				const patch = change?._tag === "RequestedChange" && change.changes[0]?._tag === "Patch" ? change.changes[0].patches[0]?.patch : undefined
				expect(patch?.layout?.padding).toEqual([24, 8, 8, 8])
			}),
		))

	it("matches a neighbour's width on a resize, and labels both size lines", () =>
		run(
			Effect.gen(function* () {
				const { play, at, camera } = yield* start({ ...props, shapes: [props.shapes[0]!, rect("b", 300, 300, 120, 100)], selection: ["a"] })
				const edge = at(100, 100)
				const dx = Math.round(19 * camera.zoom)
				yield* play.fire(canvas, "panStart", touch(edge.x, edge.y))
				yield* play.fire(canvas, "pan", touch(edge.x, edge.y, dx, 0))
				yield* play.expect(Locator.text("120", { exact: true })).toExist()
				yield* play.fire(canvas, "panEnd", touch(edge.x, edge.y, dx, 0))
				const change = play.root.emitted.find((e) => e._tag === "RequestedChange")
				const patch = change?._tag === "RequestedChange" && change.changes[0]?._tag === "Patch" ? change.changes[0].patches[0]?.patch : undefined
				expect(patch?.w).toBe(120)
			}),
		))

	it("pans when a drag starts on empty canvas, and selects nothing", () =>
		run(
			Effect.gen(function* () {
				const { play, at, camera } = yield* start(props)
				const p = at(200, 200)
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "pan", touch(p.x, p.y, 60, 0))
				yield* play.fire(canvas, "panEnd", touch(p.x, p.y, 60, 0))
				const moved = play.root.emitted.filter((e) => e._tag === "RequestedMoveCamera").at(-1)
				expect(moved?._tag === "RequestedMoveCamera" ? moved.camera.x : 0).toBeCloseTo(camera.x - 60 / camera.zoom)
				expect(play.root.emitted.some((e) => e._tag === "RequestedChange")).toBe(false)
			}),
		))

	it("clears the selection on a tap on empty canvas, and keeps it through a pan from there", () =>
		run(
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				device.setMeasure(() => ({ x: 0, y: 0, width: 400, height: 600 }))
				const { play, at } = yield* start({ ...props, selection: ["a"] })
				const p = at(200, 200)
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "pan", touch(p.x, p.y, 60, 0))
				yield* play.fire(canvas, "panEnd", touch(p.x, p.y, 60, 0))
				expect(play.root.emitted.some((e) => e._tag === "RequestedSelect")).toBe(false)
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "panEnd", touch(p.x, p.y))
				expect(play.root.emitted.filter((e) => e._tag === "RequestedSelect").at(-1)).toMatchObject({ ids: [] })
			}),
		))

	it("pans with two fingers from on a shape, leaving the shape where it was", () =>
		run(
			Effect.gen(function* () {
				const { play, at, camera } = yield* start({ ...props, selection: ["a"] })
				const p = at(50, 50)
				const two = (dx: number) => ({ ...touch(p.x, p.y, dx, 0), numberActiveTouches: 2 })
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "pan", touch(p.x, p.y, 4, 0))
				yield* play.fire(canvas, "pan", two(4))
				yield* play.fire(canvas, "pan", two(64))
				yield* play.fire(canvas, "panEnd", two(64))
				const moved = play.root.emitted.filter((e) => e._tag === "RequestedMoveCamera").at(-1)
				expect(moved?._tag === "RequestedMoveCamera" ? moved.camera.x : 0).toBeCloseTo(camera.x - 60 / camera.zoom)
				expect(play.root.emitted.some((e) => e._tag === "RequestedChange")).toBe(false)
			}),
		))

	it("zooms about the fingers when they pinch apart", () =>
		run(
			Effect.gen(function* () {
				const { play, camera } = yield* start(props)
				const finger = (id: number, x: number, y: number) => ({ pointerId: id, pointerType: "touch", pageX: x, pageY: y })
				yield* play.fire(canvas, "pointerDown", finger(1, 150, 300))
				yield* play.fire(canvas, "pointerDown", finger(2, 250, 300))
				yield* play.fire(canvas, "pointerMove", finger(2, 350, 300))
				const moved = play.root.emitted.filter((e) => e._tag === "RequestedMoveCamera").at(-1)
				const next = (moved?._tag === "RequestedMoveCamera" ? moved.camera : camera) as Camera
				expect(next.zoom).toBeCloseTo(camera.zoom * 2)
				// the world point under the fingers' first middle is under their new middle
				const before = { x: camera.x + 200 / camera.zoom, y: camera.y + 300 / camera.zoom }
				expect(toScreen(next, before).x).toBeCloseTo(250)
				// one finger left on its own doesn't pinch
				const count = play.root.emitted.length
				yield* play.fire(canvas, "pointerUp", finger(2, 350, 300))
				yield* play.fire(canvas, "pointerMove", finger(1, 100, 300))
				expect(play.root.emitted.length).toBe(count)
			}),
		))

	// Native merges the moves of fingers on one view into the last one each frame, so a frame brings
	// one finger's pointer and the touch's first finger, as these do.
	const finger = (id: number, x: number, y: number) => ({ pointerId: id, pointerType: "touch", pageX: x, pageY: y })
	const first = (x: number, y: number, dx: number) => ({ ...touch(x, y, dx, 0), numberActiveTouches: 2 })
	const lastCamera = (play: { readonly root: { readonly emitted: ReadonlyArray<{ readonly _tag: string }> } }, or: Camera) => {
		const moved = play.root.emitted.filter((e) => e._tag === "RequestedMoveCamera").at(-1) as { readonly camera?: Camera } | undefined
		return moved?.camera ?? or
	}

	it("pinches by the true distance between the fingers, about their middle", () =>
		run(
			Effect.gen(function* () {
				const { play, camera } = yield* start(props)
				yield* play.fire(canvas, "pointerDown", finger(1, 150, 300))
				yield* play.fire(canvas, "panStart", touch(150, 300))
				yield* play.fire(canvas, "pointerDown", finger(2, 250, 300))
				yield* play.fire(canvas, "pan", first(150, 300, 0))
				for (const step of [25, 50]) {
					yield* play.fire(canvas, "pan", first(150, 300, -step))
					yield* play.fire(canvas, "pointerMove", finger(2, 250 + step, 300))
				}
				const next = lastCamera(play, camera)
				expect(next.zoom).toBeCloseTo(camera.zoom * 2)
				const under = { x: camera.x + 200 / camera.zoom, y: camera.y + 300 / camera.zoom }
				expect(toScreen(next, under).x).toBeCloseTo(200)
				expect(toScreen(next, under).y).toBeCloseTo(300)
			}),
		))

	it("keeps the world under the fingers when the canvas' place is read again mid-pinch", () =>
		run(
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				// the screen is still sliding in: the canvas reads its place off to the right
				device.setMeasure(() => ({ x: 400, y: 100, width: 400, height: 600 }))
				const { play, camera } = yield* start(props)
				yield* play.fire(canvas, "pointerDown", finger(1, 150, 300))
				yield* play.fire(canvas, "panStart", touch(150, 300))
				yield* play.fire(canvas, "pointerDown", finger(2, 250, 300))
				// the slide ends and the place comes back true, with both fingers down
				device.setMeasure(() => ({ x: 0, y: 0, width: 400, height: 600 }))
				yield* play.fire(canvas, "layout", { layout: { x: 0, y: 0, width: 400, height: 600 } })
				const before = lastCamera(play, camera)
				yield* play.fire(canvas, "pan", first(150, 300, 0))
				for (const step of [25, 50]) {
					yield* play.fire(canvas, "pan", first(150, 300, -step))
					yield* play.fire(canvas, "pointerMove", finger(2, 250 + step, 300))
				}
				const next = lastCamera(play, before)
				expect(next.zoom).toBeCloseTo(before.zoom * 2)
				const under = { x: before.x + 200 / before.zoom, y: before.y + 300 / before.zoom }
				expect(toScreen(next, under).x).toBeCloseTo(200)
				expect(toScreen(next, under).y).toBeCloseTo(300)
			}),
		))

	it("pans with a two-finger swipe, keeping the zoom", () =>
		run(
			Effect.gen(function* () {
				const { play, camera } = yield* start(props)
				yield* play.fire(canvas, "pointerDown", finger(1, 150, 300))
				yield* play.fire(canvas, "panStart", touch(150, 300))
				yield* play.fire(canvas, "pointerDown", finger(2, 250, 300))
				yield* play.fire(canvas, "pan", first(150, 300, 0))
				for (const step of [20, 40, 60]) {
					yield* play.fire(canvas, "pan", first(150, 300, step))
					yield* play.fire(canvas, "pointerMove", finger(2, 250 + step, 300))
				}
				yield* play.fire(canvas, "panEnd", first(150, 300, 60))
				const next = lastCamera(play, camera)
				expect(next.zoom).toBeCloseTo(camera.zoom)
				expect(next.x).toBeCloseTo(camera.x - 60 / camera.zoom)
			}),
		))

	it("drops the first finger's press when a second arrives, selecting nothing", () =>
		run(
			Effect.gen(function* () {
				const { play, at } = yield* start(props)
				const p = at(350, 350)
				yield* play.fire(canvas, "pointerDown", finger(1, p.x, p.y))
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "pointerDown", finger(2, p.x + 80, p.y))
				yield* play.fire(canvas, "pan", first(p.x, p.y, 0))
				yield* play.fire(canvas, "pan", first(p.x, p.y, 30))
				yield* play.fire(canvas, "panEnd", first(p.x, p.y, 30))
				expect(play.root.emitted.some((e) => e._tag === "RequestedSelect")).toBe(false)
				expect(play.root.emitted.some((e) => e._tag === "RequestedChange")).toBe(false)
			}),
		))

	it("selects under a finger held still a moment, before it moves", () =>
		run(
			Effect.gen(function* () {
				const { play, at } = yield* start(props)
				const p = at(350, 350)
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				expect(play.root.emitted.some((e) => e._tag === "RequestedSelect")).toBe(false)
				yield* Effect.sleep("200 millis")
				expect(play.root.emitted.filter((e) => e._tag === "RequestedSelect").at(-1)).toMatchObject({ ids: ["b"] })
				yield* play.fire(canvas, "panEnd", touch(p.x, p.y))
			}),
		))

	it("opens a wide frame fitted whole on a phone, not cut off at half size", () =>
		run(
			Effect.gen(function* () {
				const { at, camera } = yield* start({ ...props, shapes: [rect("cover", 0, 0, 1440, 960)] })
				expect(camera.zoom).toBeLessThan(0.5)
				expect(at(0, 0).x).toBeGreaterThanOrEqual(0)
				expect(at(1440, 960).x).toBeLessThanOrEqual(400)
			}),
		))

	it("fits a tall frame clear of the zoom bar, its corner handle in reach", () =>
		run(
			Effect.gen(function* () {
				const { at } = yield* start({ ...props, shapes: [rect("screen", 0, 0, 390, 844)], selection: ["screen"], insets: { bottom: 64 } })
				expect(at(390, 844).y).toBeLessThanOrEqual(600 - 64)
			}),
		))

	it("leaves a handle's touch to the handle when a comment pin stands by it", () =>
		run(
			Effect.gen(function* () {
				const { play } = yield* start({ ...props, selection: ["a"], pins: [{ id: "p1", x: 100, y: 110, author: "Priya", count: 1 }, { id: "p2", x: 300, y: 260, author: "Tom", count: 2 }] })
				const pin = (id: string) => Locator.get(play.root.container, Locator.testId(`pin-${id}`))!.props!
				expect(pin("p1")["pointerEvents"]).toBe("none")
				expect(pin("p2")["pointerEvents"]).toBe("auto")
			}),
		))

	it("lands the first tap on a screen still settling after its last measure", () =>
		run(
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				// the screen slid in slower than the canvas waited: its last measure is off to the right
				device.setMeasure(() => ({ x: 400, y: 100, width: 400, height: 600 }))
				const { play, at } = yield* start(props)
				yield* Effect.sleep("600 millis")
				device.setMeasure(() => ({ x: 0, y: 0, width: 400, height: 600 }))
				const p = at(50, 50)
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "panEnd", touch(p.x, p.y))
				expect(play.root.emitted.filter((e) => e._tag === "RequestedSelect").at(-1)).toMatchObject({ ids: ["a"] })
			}),
		))

	it("ends a tap that lifts before the canvas' place is read once it is", () =>
		run(
			Effect.gen(function* () {
				// no place to read: the tap waits a moment, then ends where the canvas was last found
				const { play, at } = yield* start(props)
				const p = at(50, 50)
				yield* play.fire(canvas, "panStart", touch(p.x, p.y))
				yield* play.fire(canvas, "panEnd", touch(p.x, p.y))
				yield* Effect.sleep("200 millis")
				expect(play.root.emitted.filter((e) => e._tag === "RequestedSelect").at(-1)).toMatchObject({ ids: ["a"] })
			}),
		))
})

describe("a whiteboard on native in dark mode", () => {
	const board = (scheme: "light" | "dark", sketch = true) => {
		const s = Scene.start(CanvasViewport, {
			label: "Board", selection: [], tool: "select", sketch,
			shapes: [
				{ id: "frame", kind: "frame", name: "Went well", parent: null, x: 0, y: 0, w: 300, h: 200, fills: [{ id: "f", color: "#FFFFFF" }] },
				rect("note", 20, 20, 80, 80, { fills: [{ id: "n", color: "#B2F2BB" }] }),
				{ id: "words", kind: "text", name: "Text", parent: null, x: 0, y: 240, w: 200, h: 26, text: "Sprint 14", fills: [{ id: "t", color: "#1E1E1E" }] },
			],
		})
		s.shared(themeSource.provider, { name: "default", scheme, reduceMotion: false, fonts: {} })
		return { s, theme: themeFor({ name: "default", scheme, reduceMotion: false, fonts: {} }) }
	}
	const colors = (s: ReturnType<typeof board>["s"], id: string) =>
		[s.get(Locator.testId(`shape-${id}`)), ...Locator.elements(s.get(Locator.testId(`shape-${id}`)))].flatMap((n) => [n.props?.backgroundColor, n.props?.fill, n.props?.color]).filter((c) => typeof c === "string")

	it("turns its paper and ink to the theme's, and keeps the colors people picked", () => {
		const { s, theme } = board("dark")
		expect(colors(s, "frame")).toContain(theme.color.panel)
		expect(colors(s, "frame").join(" ")).not.toMatch(/#ffffff|255, 255, 255/i)
		expect(colors(s, "words")).toContain(theme.color.fg)
		expect(colors(s, "note").join(" ")).toMatch(/178, 242, 187|#b2f2bb/i)
	})

	it("does the same for a clean board, as a wiki page's is", () => {
		const { s, theme } = board("dark", false)
		expect(colors(s, "frame")).toContain(theme.color.panel)
	})

	it("stays paper in light mode", () => {
		const { s } = board("light")
		expect(colors(s, "frame").join(" ")).toMatch(/#ffffff|255, 255, 255/i)
	})
})
