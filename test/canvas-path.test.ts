import { describe, expect, it } from "vitest"
import { sceneToSvg } from "../src/canvas/Export.ts"
import { hitsShape } from "../src/canvas/Hit.ts"
import { dragPart, hitsPath, partAt, pathBounds, pathData, placePath, smoothNode, toggleSmooth } from "../src/canvas/Path.ts"
import { indexScene, resizeChanges, type Shape, type VectorPath } from "../src/canvas/Scene.ts"
import { CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, reduce } from "../src/canvas/Viewport.core.ts"

const triangle: VectorPath = { closed: true, nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 80 }] }
const arc: VectorPath = { closed: false, nodes: [{ x: 0, y: 50, out: { x: 0, y: -50 } }, { x: 100, y: 50, in: { x: 0, y: -50 } }] }

describe("vector paths", () => {
	it("writes straight runs and curves as SVG path data", () => {
		expect(pathData(triangle)).toBe("M0 0 L100 0 L50 80 Z")
		expect(pathData(arc)).toBe("M0 50 C0 0 100 0 100 50")
	})

	it("bounds the curve, not its handles, and places a drawn path at its corner", () => {
		const b = pathBounds(arc)
		expect(b.x).toBe(0)
		expect(b.w).toBe(100)
		// the curve peaks three quarters of the way to its handles
		expect(Math.round(b.y)).toBe(13)
		const placed = placePath({ closed: false, nodes: [{ x: 210, y: 320 }, { x: 260, y: 300 }] })
		expect(placed).toMatchObject({ x: 210, y: 300, w: 50, h: 20 })
		expect(placed.path.nodes).toEqual([{ x: 0, y: 20 }, { x: 50, y: 0 }])
	})

	it("hits the line, and inside a closed filled path", () => {
		expect(hitsPath(triangle, { x: 50, y: 1 }, 2, false)).toBe(true)
		expect(hitsPath(triangle, { x: 50, y: 30 }, 2, false)).toBe(false)
		expect(hitsPath(triangle, { x: 50, y: 30 }, 2, true)).toBe(true)
		expect(hitsPath(arc, { x: 50, y: 13 }, 2, false)).toBe(true)
		const shape: Shape = { id: "v", kind: "path", name: "Vector", parent: null, x: 10, y: 10, w: 100, h: 80, path: triangle, fills: [{ id: "f", color: "#D9D9D9" }] }
		expect(hitsShape(indexScene([shape]), shape, { x: 60, y: 40 }, 2)).toBe(true)
		expect(hitsShape(indexScene([shape]), shape, { x: 105, y: 80 }, 2)).toBe(false)
	})

	it("stretches with a resize, handles included, and exports", () => {
		const shape: Shape = { id: "v", kind: "path", name: "Vector", parent: null, x: 0, y: 0, w: 100, h: 50, path: arc, strokes: [{ id: "s", color: "#000000" }], strokeWidth: 2 }
		const resized = resizeChanges([shape], ["v"], { x: 0, y: 0, w: 100, h: 50 }, { x: 0, y: 0, w: 200, h: 50 })
		expect(JSON.stringify(resized)).toContain('"out":{"x":0,"y":-50}')
		expect(JSON.stringify(resized)).toContain('"x":200')
		expect(sceneToSvg([shape], { sketch: false, look: "design", background: null })?.svg).toContain('d="M0 50 C0 0 100 0 100 50" fill="none" stroke=')
	})
})

describe("the pen tool", () => {
	const props: CanvasViewportProps = { label: "Page", shapes: [], selection: [], tool: "path" }
	const start: CanvasViewportModel = {
		camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
		editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
	}
	const press = (x: number, y: number, clicks = 1) => CanvasViewportMessage.PressedPointer({ x, y, button: 0, clicks, target: null, handle: null, label: false, shift: false, alt: false, mod: false })
	const move = (x: number, y: number) => CanvasViewportMessage.MovedPointer({ x, y, target: null, pressed: true, shift: false, alt: false, mod: false })
	const release = (x: number, y: number) => CanvasViewportMessage.ReleasedPointer({ x, y, target: null, shift: false, alt: false, mod: false })
	const run = (messages: ReadonlyArray<CanvasViewportMessage>) =>
		messages.reduce<{ model: CanvasViewportModel; events: ReadonlyArray<unknown> }>((acc, msg) => {
			const next = reduce(props, acc.model, msg)
			return { model: next.model, events: [...acc.events, ...next.events] }
		}, { model: start, events: [] })

	it("adds a node per press, pulls a curve on a drag, and closes on the first node", () => {
		const drawn = run([press(100, 100), release(100, 100), press(200, 100), move(240, 100), release(240, 100), press(150, 180), release(150, 180)])
		expect(drawn.model.gesture).toMatchObject({ _tag: "Penning", dragging: false })
		const g = drawn.model.gesture as Extract<CanvasViewportModel["gesture"], { _tag: "Penning" }>
		expect(g.nodes[1]).toEqual(smoothNode({ x: 200, y: 100 }, { x: 240, y: 100 }))
		const closed = reduce(props, drawn.model, press(103, 102))
		expect(closed.model.gesture).toEqual(idle)
		expect(closed.events[0]).toMatchObject({ _tag: "RequestedChange", changes: [{ _tag: "Create", shapes: [{ kind: "path", path: { closed: true }, fills: [{ color: "#D9D9D9" }] }] }] })
		expect(closed.events.at(-1)).toEqual({ _tag: "RequestedTool", tool: "select" })
	})

	it("ends an open path with Enter, a double-click or a tap on the last node, and drops a lone node", () => {
		const two = run([press(0, 0), release(0, 0), press(100, 0), release(100, 0)])
		const enter = reduce(props, two.model, CanvasViewportMessage.PressedKey({ key: "Enter", repeat: false, shift: false, alt: false, mod: false }))
		expect(enter.events[0]).toMatchObject({ changes: [{ shapes: [{ kind: "path", path: { closed: false }, w: 100 }] }] })
		expect((enter.events[0] as { changes: ReadonlyArray<{ shapes: ReadonlyArray<Shape> }> }).changes[0]!.shapes[0]!.fills).toBeUndefined()
		expect(reduce(props, two.model, press(100, 0)).events[0]).toMatchObject({ changes: [{ shapes: [{ path: { closed: false } }] }] })
		expect(reduce(props, two.model, press(300, 300, 2)).events[0]).toMatchObject({ changes: [{ shapes: [{ path: { closed: false } }] }] })
		const one = run([press(0, 0), release(0, 0)])
		expect(reduce(props, one.model, CanvasViewportMessage.PressedKey({ key: "Escape", repeat: false, shift: false, alt: false, mod: false })).events).toEqual([])
	})
})

describe("editing a path's nodes", () => {
	const shape: Shape = { id: "v", kind: "path", name: "Vector", parent: null, x: 100, y: 100, w: 100, h: 80, path: triangle, fills: [{ id: "f", color: "#D9D9D9" }] }
	const props: CanvasViewportProps = { label: "Page", shapes: [shape], selection: ["v"], tool: "select" }
	const start: CanvasViewportModel = {
		camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
		editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
	}
	const press = (x: number, y: number, clicks = 1) => CanvasViewportMessage.PressedPointer({ x, y, button: 0, clicks, target: null, handle: null, label: false, shift: false, alt: false, mod: false })
	const key = (k: string) => CanvasViewportMessage.PressedKey({ key: k, repeat: false, shift: false, alt: false, mod: false })
	const open = reduce(props, start, key("Enter")).model

	it("finds handles before nodes, drags with a mirrored partner, and toggles smooth", () => {
		expect(partAt(arc.nodes, { x: 1, y: 1 }, 4)).toEqual({ node: 0, part: "out" })
		expect(partAt(arc.nodes, { x: 99, y: 51 }, 4)).toEqual({ node: 1, part: "node" })
		expect(dragPart(arc.nodes[1]!, "in", { x: 100, y: 20 }, true)).toEqual({ x: 100, y: 50, in: { x: 0, y: -30 } })
		expect(dragPart({ x: 0, y: 0, in: { x: -5, y: 0 }, out: { x: 5, y: 0 } }, "out", { x: 0, y: 10 }, true)).toEqual({ x: 0, y: 0, in: { x: 0, y: -10 }, out: { x: 0, y: 10 } })
		expect(toggleSmooth(triangle, 1)).toMatchObject({ x: 100, y: 0, out: { x: 12.5, y: 20 } })
		expect(toggleSmooth(arc, 0)).toEqual({ x: 0, y: 50 })
	})

	it("opens with Enter, moves a node and refits the layer, and closes with Escape", () => {
		expect(open.gesture).toEqual({ _tag: "PathEditing", id: "v", active: null, drag: null })
		const pressed = reduce(props, open, press(200, 100)).model
		const moved = reduce(props, pressed, CanvasViewportMessage.MovedPointer({ x: 260, y: 90, target: null, pressed: true, shift: false, alt: false, mod: false })).model
		const done = reduce(props, moved, CanvasViewportMessage.ReleasedPointer({ x: 260, y: 90, target: null, shift: false, alt: false, mod: false }))
		expect(done.model.gesture).toMatchObject({ _tag: "PathEditing", active: 1, drag: null })
		expect(done.events[0]).toMatchObject({ _tag: "RequestedChange", changes: [{ _tag: "Patch", patches: [{ id: "v", patch: { x: 100, y: 90, w: 160, h: 90 } }] }] })
		expect(reduce(props, done.model, key("Escape")).model.gesture).toEqual(idle)
	})

	it("deletes the pressed node, keeps two, and lets a press elsewhere end the editing", () => {
		const pressed = reduce(props, open, press(150, 180)).model
		const released = reduce(props, pressed, CanvasViewportMessage.ReleasedPointer({ x: 150, y: 180, target: null, shift: false, alt: false, mod: false }))
		expect(released.events).toEqual([])
		expect(JSON.stringify(reduce(props, released.model, key("Backspace")).events)).toContain('"nodes":[{"x":0,"y":0},{"x":100,"y":0}]')
		const away = reduce(props, open, press(500, 500))
		expect(away.model.gesture._tag).toBe("Marquee")
	})

	it("opens on a double-click", () => {
		const hit = CanvasViewportMessage.PressedPointer({ x: 150, y: 101, button: 0, clicks: 2, target: "v", handle: null, label: false, shift: false, alt: false, mod: false })
		expect(reduce(props, start, hit).model.gesture).toMatchObject({ _tag: "PathEditing", id: "v" })
	})
})
