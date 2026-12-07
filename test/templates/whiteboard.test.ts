import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { connectorEnds, indexScene, type Shape } from "../../src/canvas/Scene.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { arrowRuns, diagramExamples, diagramShapes, diagramSummary, parseDiagram, runCrossesBox } from "../../src/templates/whiteboard/components/diagram.ts"
import { exportBounds, sceneToSvg, wrapText } from "../../src/canvas/Export.ts"
import { itemFrom, librarySets, placeShapes } from "../../src/templates/whiteboard/components/library.ts"
import { cursorBox, obstacles, peersAt } from "../../src/templates/whiteboard/components/presence.ts"
import { readSketch, realShape } from "../../src/templates/whiteboard/components/real.ts"
import { applyPick, boardStyle, styleRows } from "../../src/templates/whiteboard/components/style.ts"
import { slidesOf } from "../../src/templates/whiteboard/pages/BoardPage.ts"
import { BoardRoute } from "../../src/templates/whiteboard/routes.ts"
import { Boards } from "../../src/templates/whiteboard/services/Boards.ts"
import { firstBoard, seedBoards } from "../../src/templates/whiteboard/services/seed.ts"

// The whiteboard's pure pieces: the Assistant's diagrams and made-real screens, the Style panel's
// picks, the Library, export, presence and slides; and the sample service as a backend must behave.

const run = <A, E>(effect: Effect.Effect<A, E, Boards>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Boards.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

const board = (id: string) => run(Effect.gen(function* () { return yield* (yield* Boards).board(id) }))

describe("whiteboard: diagrams from text", () => {
	it("reads chains, decisions and labeled branches, and merges repeated steps", () => {
		const d = parseDiagram("Open the app -> Signed in? -> yes: Home feed\nSigned in? -> no: Sign up -> Home feed")
		expect(d.steps.map((s) => s.text)).toEqual(["Open the app", "Signed in?", "Home feed", "Sign up"])
		expect(d.steps.find((s) => s.text === "Signed in?")?.decision).toBe(true)
		expect(d.links.map((l) => l.label)).toEqual(["", "Yes", "No", ""].map((x) => x === "" ? "" : expect.stringMatching(new RegExp(x, "iu"))))
		expect(diagramSummary(d)).toMatch(/4 shapes and 4 arrows/u)
	})

	it("draws bound arrows that leave and reach their shapes", () => {
		const d = parseDiagram("Start -> Check? -> yes: Done")
		const shapes = diagramShapes(d, { x: 0, y: 0 }, "d", { sketch: true, stroke: "#1E1E1E" })
		const index = indexScene(shapes)
		const arrows = shapes.filter((s) => s.kind === "arrow")
		expect(arrows).toHaveLength(2)
		for (const a of arrows) {
			expect(index.byId.has(a.from!.shape!)).toBe(true)
			expect(index.byId.has(a.to!.shape!)).toBe(true)
		}
		expect(shapes.some((s) => s.kind === "diamond")).toBe(true)
		// an empty description draws nothing
		expect(parseDiagram("   ").steps).toEqual([])
	})

	it.each(diagramExamples.map((e) => [e.label, e.text] as const))("lays out %s with no overlaps and no arrow through a step", (_, text) => {
		const shapes = diagramShapes(parseDiagram(text), { x: 100, y: 50 }, "d", { sketch: true, stroke: "#1E1E1E" })
		const nodes = shapes.filter((s) => s.kind === "rect" || s.kind === "ellipse" || s.kind === "diamond")
		for (const [i, a] of nodes.entries()) {
			for (const b of nodes.slice(i + 1)) {
				expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.name} overlaps ${b.name}`).toBe(true)
			}
		}
		const runs = arrowRuns(shapes)
		expect(runs.length).toBe(shapes.filter((s) => s.kind === "arrow").length)
		for (const run of runs) {
			for (const [k, q] of run.points.slice(1).entries()) {
				const p = run.points[k]!
				// every run is square: horizontal or vertical
				expect(Math.abs(p.x - q.x) < 0.5 || Math.abs(p.y - q.y) < 0.5, `${run.id} has a slanted run`).toBe(true)
				for (const node of nodes) {
					if (node.id === run.from || node.id === run.to) continue
					expect(runCrossesBox(p, q, node), `${run.id} crosses ${node.name}`).toBe(false)
				}
			}
		}
		// labels ride on their arrows rather than standing as shapes of their own
		expect(shapes.filter((s) => s.kind === "text").every((t) => t.parent !== undefined)).toBe(true)
		// the same words draw the same diagram
		expect(diagramShapes(parseDiagram(text), { x: 100, y: 50 }, "d", { sketch: true, stroke: "#1E1E1E" })).toEqual(shapes)
	})

	it("sends a decision's yes to the right, its no down, and loops back under the row", () => {
		const shapes = diagramShapes(parseDiagram(diagramExamples[0]!.text), { x: 0, y: 0 }, "d", { sketch: false, stroke: "#000" })
		const named = (name: string) => shapes.find((s) => s.name === name && s.kind !== "text")!
		const signed = named("Signed in?")
		expect(named("Home feed").y + named("Home feed").h / 2).toBe(signed.y + signed.h / 2)
		expect(named("Home feed").x).toBeGreaterThan(signed.x)
		expect(named("Sign up").y).toBeGreaterThan(signed.y + signed.h)
		const loop = arrowRuns(shapes).find((r) => r.from === named("Resend code").id)!
		const lowest = Math.max(...shapes.filter((s) => s.kind !== "arrow").map((s) => s.y + s.h))
		expect(Math.max(...loop.points.map((p) => p.y))).toBeGreaterThan(lowest)
	})
})

describe("whiteboard: make it real", () => {
	it("reads the checkout sketch into fields and a button, and follows the note pointing at it", async () => {
		const shapes = (await board("checkout")).shapes
		const parts = readSketch(shapes, "pay")
		expect(parts.filter((p) => p.kind === "field").map((p) => "text" in p && p.text)).toEqual(["Card number", "MM / YY", "CVC"])
		const pay = parts.find((p) => p.kind === "button")
		expect(pay !== undefined && "text" in pay && pay.text).toBe("Pay $184")
		// "make this green" points at the pay button
		expect(pay !== undefined && "color" in pay && pay.color).toMatch(/^#2F9E44$/iu)
	})

	it("places the screen beside the frame, clear of the frames next to it", async () => {
		const shapes = (await board("checkout")).shapes
		const screen = realShape(shapes, "pay", "made")!
		const frames = shapes.filter((s) => s.kind === "frame" && s.id !== "pay")
		expect(screen.kind).toBe("image")
		expect(frames.every((f) => f.x + f.w <= screen.x || screen.x + screen.w <= f.x || f.y >= screen.y + screen.h || f.y + f.h <= screen.y)).toBe(true)
		expect(realShape(shapes, "missing", "x")).toBeNull()
	})
})

describe("whiteboard: the Style panel", () => {
	it("restyles the selection as one change and remembers the pick for new shapes", async () => {
		const shapes = (await board(firstBoard)).shapes
		const { style, changes } = applyPick(boardStyle, shapes, ["f-build"], { _tag: "stroke", color: "#E03131" })
		expect(style.stroke).toBe("#E03131")
		expect(changes.length).toBeGreaterThan(0)
		const none = applyPick(boardStyle, shapes, [], { _tag: "fillStyle", fillStyle: "cross-hatch" })
		expect(none.style.fillStyle).toBe("cross-hatch")
		expect(none.changes).toEqual([])
	})

	it("shows only the rows that apply", () => {
		expect(styleRows("arrow", []).arrow).toBe(true)
		expect(styleRows("arrow", []).background).toBe(false)
		expect(styleRows("sticky", []).sticky).toBe(true)
		expect(styleRows("rect", []).background).toBe(true)
	})
})

describe("whiteboard: library, export, presence and slides", () => {
	it("places a library item with fresh ids, keeping its arrows bound", () => {
		const item = librarySets[0]!.items[0]!
		const placed = placeShapes(item.shapes, { x: 500, y: 500 }, (n) => `p${n}`)
		expect(placed.map((s) => s.id)).toEqual(item.shapes.map((_, n) => `p${n}`))
		const ids = new Set(placed.map((s) => s.id))
		for (const s of placed) {
			if (s.parent != null) expect(ids.has(s.parent)).toBe(true)
			if (s.from?.shape !== undefined) expect(ids.has(s.from.shape)).toBe(true)
		}
	})

	it("copies the selection with its children for the clipboard and the library", async () => {
		const shapes = (await board(firstBoard)).shapes
		const item = itemFrom(shapes, ["well"], "x", "Went well")!
		expect(item.shapes.filter((s) => (s.parent ?? null) === null).map((s) => s.kind)).toEqual(["frame"])
		expect(item.shapes.length).toBeGreaterThan(4)
		expect(itemFrom(shapes, [], "x", "none")).toBeNull()
	})

	it("serializes the board to an SVG with text, frames and arrowheads", async () => {
		const shapes = (await board(firstBoard)).shapes
		const out = sceneToSvg(shapes, { sketch: true, background: "#FFFFFF" })!
		expect(out.svg.startsWith("<svg")).toBe(true)
		expect(out.svg).toContain("Release flow")
		expect(out.svg).toContain("Tests pass?")
		const bounds = exportBounds(shapes)!
		expect(out.w).toBeGreaterThanOrEqual(bounds.w)
		// the same board serializes the same way
		expect(sceneToSvg(shapes, { sketch: true, background: "#FFFFFF" })!.svg).toBe(out.svg)
		expect(sceneToSvg([], { sketch: false, background: null })).toBeNull()
		expect(wrapText("one two three four five six", 60, 16).length).toBeGreaterThan(1)
	})

	it("plays collaborators back the same way every time", async () => {
		const b = await board(firstBoard)
		expect(peersAt(b.shapes, b.members, 7)).toEqual(peersAt(b.shapes, b.members, 7))
		expect(peersAt(b.shapes, b.members, 7).map((p) => p.cursor)).not.toEqual(peersAt(b.shapes, b.members, 30).map((p) => p.cursor))
	})

	it("keeps cursors and comment pins off every note and line of text", () => {
		type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
		const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
		for (const b of seedBoards) {
			const blocked = obstacles(b.shapes)
			for (let tick = 0; tick < 1000; tick++) {
				for (const p of peersAt(b.shapes, b.members, tick)) {
					// every sample collaborator has a cursor on the board
					const cursor = p.cursor
					expect(cursor, `${b.id} ${p.name} at tick ${tick}`).toBeTruthy()
					if (cursor === null || cursor === undefined) continue
					expect(blocked.filter((box) => hits(cursorBox(cursor, p.name), box)), `${b.id} ${p.name} at tick ${tick}`).toEqual([])
				}
			}
			// a pin is 28px with its tip at the point, drawn up and to the right; at half size that is 56 of the board's units
			for (const t of b.threads) expect(blocked.filter((box) => hits({ x: t.x, y: t.y - 56, w: 56, h: 56 }, box)), `${b.id} ${t.id}`).toEqual([])
		}
	})

	it("presents top-level frames in reading order", async () => {
		const slides = slidesOf((await board(firstBoard)).shapes).map((s) => s.id)
		expect(slides).toEqual(["well", "improve", "actions", "flow"])
	})
})

describe("whiteboard: sample service and routes", () => {
	it("lists, creates, saves and renames boards", () =>
		run(Effect.gen(function* () {
			const boards = yield* Boards
			expect((yield* boards.list).map((b) => b.id)).toEqual(["retro", "checkout"])
			const made = yield* boards.create("b1", "Planning")
			expect(made.shapes).toEqual([])
			const note: Shape = { id: "n", kind: "sticky", name: "Sticky note", x: 0, y: 0, w: 200, h: 200, text: "hi" }
			yield* boards.saveShapes("b1", [note])
			yield* boards.rename("b1", "Q3 planning")
			const back = yield* boards.board("b1")
			expect(back.name).toBe("Q3 planning")
			expect(back.shapes).toEqual([note])
			expect(yield* Effect.flip(boards.board("nope"))).toMatchObject({ _tag: "BoardNotFound" })
		})))

	it("keeps arrows attached to the shapes they join in the seed", async () => {
		const shapes = (await board(firstBoard)).shapes
		const index = indexScene(shapes)
		const l3 = index.byId.get("l3")!
		const [a, b] = connectorEnds(index, l3)
		expect(Number.isFinite(a.x) && Number.isFinite(b.x)).toBe(true)
	})

	it("prints and parses board links", () => {
		const route = BoardRoute.Board({ params: { id: "checkout" }, search: { section: "pay" } })
		expect(BoardRoute.print(route)).toBe("/boards/checkout?section=pay")
		expect(BoardRoute.parse("/")._tag).toBe("Some")
	})
})
