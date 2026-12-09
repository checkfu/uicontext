import { inFrame, type Shape } from "../../../canvas/Scene.ts"
import { sketchFonts } from "../../../canvas/Sketch.ts"
import { sampleNow } from "../../shared/clock.ts"
import type { Board, BoardMember, BoardThread } from "../domain/Board.ts"

// The sample boards: a product team's sprint retro (three sections of sticky notes, a release flow
// drawn as a flowchart with arrows that stay attached, a doodle) and a checkout flow sketched as
// four wireframe screens, one frame each, with a note asking for a change. Both are drawn by hand.

const ink = "#1E1E1E"
const hand = sketchFonts.hand
const font = (size: number, align: "left" | "center" = "left", weight = 400) => ({ family: hand, size, weight, lineHeight: 1.3, letterSpacing: 0, align })

const green = "#B2F2BB", orange = "#FFD8A8", blue = "#A5D8FF", yellow = "#FFEC99", pink = "#FCC2D7"

const note = (id: string, x: number, y: number, text: string, color: string): Shape =>
	({ id, kind: "sticky", name: "Sticky note", x, y, w: 180, h: 180, text, fills: [{ id: `${id}-f`, color }], font: { ...font(20, "center"), lineHeight: 1.35 } })
const dot = (id: string, x: number, y: number): Shape =>
	({ id, kind: "ellipse", name: "Vote dot", x, y, w: 22, h: 22, fills: [{ id: `${id}-f`, color: "#E03131" }] })
const section = (id: string, name: string, x: number, y: number, w: number, h: number, children: ReadonlyArray<Shape>) =>
	inFrame({ id, kind: "frame", name, x, y, w, h, fills: [{ id: `${id}-f`, color: "#FFFFFF" }], radius: 8 }, children)
const text = (id: string, x: number, y: number, w: number, body: string, size = 20, color = ink, align: "left" | "center" = "left"): Shape =>
	({ id, kind: "text", name: "Text", x, y, w, h: Math.ceil(size * 1.3) * body.split("\n").length, text: body, fills: [{ id: `${id}-f`, color }], font: font(size, align) })

/** A box, ellipse or diamond with its label, in a frame's coordinates. */
const step = (id: string, kind: "rect" | "ellipse" | "diamond", x: number, y: number, w: number, h: number, label: string, fill: string | null, parent: string): ReadonlyArray<Shape> => [
	{ id, kind, name: label, parent, x, y, w, h, radius: kind === "rect" ? 14 : 0, fills: fill === null ? [] : [{ id: `${id}-f`, color: fill }], strokes: [{ id: `${id}-s`, color: ink }], strokeWidth: 2, ...(fill !== null && { fillStyle: "hachure" as const }) },
	{ id: `${id}-t`, kind: "text", name: "Label", parent: id, x: x + 10, y: y + h / 2 - 13, w: w - 20, h: 26, text: label, fills: [{ id: `${id}-t-f`, color: ink }], font: font(label.length > 16 ? 16 : 19, "center") },
]
const arrow = (id: string, from: string, to: string, extra: Partial<Shape> = {}): Shape =>
	({ id, kind: "arrow", name: "Arrow", x: 0, y: 0, w: 0, h: 0, from: { x: 0, y: 0, shape: from }, to: { x: 0, y: 0, shape: to }, route: "straight", strokes: [{ id: `${id}-s`, color: ink }], strokeWidth: 2, ...extra })

/** Children written relative to a frame, placed in board units. */
const at = (frame: { readonly x: number; readonly y: number }, shapes: ReadonlyArray<Shape>) => shapes.map((s) => ({ ...s, x: s.x + frame.x, y: s.y + frame.y }))

// --- the retro ------------------------------------------------------------------------------------

const flowFrame = { x: 0, y: 620 }
const flow: ReadonlyArray<Shape> = [
	{ id: "flow", kind: "frame", name: "Release flow", x: flowFrame.x, y: flowFrame.y, w: 1460, h: 430, fills: [{ id: "flow-f", color: "#FFFFFF" }], radius: 8 },
	...at(flowFrame, [
		...step("f-merge", "ellipse", 40, 150, 180, 84, "Merge to main", green, "flow"),
		...step("f-build", "rect", 300, 150, 180, 84, "Build and test", blue, "flow"),
		...step("f-check", "diamond", 560, 134, 190, 116, "Tests pass?", yellow, "flow"),
		...step("f-ship", "rect", 840, 150, 190, 84, "Staged rollout", blue, "flow"),
		...step("f-done", "ellipse", 1120, 150, 190, 84, "100% of users", green, "flow"),
		...step("f-fix", "rect", 560, 320, 190, 76, "Fix and retry", pink, "flow"),
	]),
	arrow("l1", "f-merge", "f-build", { parent: "flow" }),
	arrow("l2", "f-build", "f-check", { parent: "flow" }),
	arrow("l3", "f-check", "f-ship", { parent: "flow", text: "yes", font: font(16, "center") }),
	arrow("l4", "f-ship", "f-done", { parent: "flow" }),
	arrow("l5", "f-check", "f-fix", { parent: "flow", text: "no", font: font(16, "center") }),
	arrow("l6", "f-fix", "f-build", { parent: "flow", route: "curved", dash: "dashed" }),
]

const doodle: Shape = {
	id: "doodle", kind: "draw", name: "Drawing", x: 1560, y: 400, w: 260, h: 140,
	points: [[0, 130], [18, 112], [36, 118], [58, 92], [80, 98], [104, 70], [126, 78], [150, 48], [176, 54], [204, 26], [232, 16], [260, 0]],
	strokes: [{ id: "doodle-s", color: "#E03131" }], strokeWidth: 4,
}

const retroShapes: ReadonlyArray<Shape> = [
	text("title", 0, -176, 900, "Sprint 14 retro", 44, ink),
	text("subtitle", 0, -112, 900, "Add notes to each section. Vote with a dot. 20 minutes.", 22, "#868E96"),
	...section("well", "Went well", 0, 0, 640, 520, [
		note("w1", 30, 40, "Release train left on time", green),
		note("w2", 230, 40, "Pairing on the streak logic", green),
		note("w3", 430, 40, "Fewer pages at night", green),
		note("w4", 30, 260, "Design review before build", green),
		dot("w1-v", 168, 50), dot("w1-v2", 140, 50), dot("w3-v", 568, 50),
	]),
	...section("improve", "To improve", 700, 0, 640, 520, [
		note("i1", 30, 40, "Flaky checkout tests", orange),
		note("i2", 230, 40, "Too many meetings on Tuesday", orange),
		note("i3", 30, 260, "Specs changed after handoff", pink),
		dot("i1-v", 168, 50), dot("i1-v2", 140, 50), dot("i1-v3", 112, 50), dot("i3-v", 168, 270),
	]),
	...section("actions", "Actions", 1400, 0, 460, 280, [
		note("a1", 30, 50, "Quarantine flaky tests\n— Ines", blue),
		note("a2", 250, 50, "Freeze specs at handoff\n— Ravi", yellow),
	]),
	doodle,
	text("doodle-label", 1560, 560, 320, "Crash-free sessions,\nup and to the right", 20, "#E03131"),
	...flow,
]

// --- the checkout flow ----------------------------------------------------------------------------

const screen = (id: string, name: string, x: number, children: ReadonlyArray<Shape>) =>
	inFrame({ id, kind: "frame", name, x, y: 0, w: 320, h: 560, fills: [{ id: `${id}-f`, color: "#FFFFFF" }], radius: 20 }, children)
const button = (id: string, y: number, label: string) => step(id, "rect", 30, y, 260, 52, label, null, "")
const field = (id: string, y: number, label: string, w = 260, x = 30): ReadonlyArray<Shape> => [
	{ id, kind: "rect", name: label, x, y, w, h: 48, radius: 8, strokes: [{ id: `${id}-s`, color: "#868E96" }], strokeWidth: 2 },
	{ id: `${id}-t`, kind: "text", name: "Label", parent: id, x: x + 14, y: y + 11, w: w - 28, h: 26, text: label, fills: [{ id: `${id}-t-f`, color: "#868E96" }], font: font(18) },
]
/** Steps written for a frame get the frame as parent through `inFrame`; their labels keep their box. */
const inScreen = (shapes: ReadonlyArray<Shape>): ReadonlyArray<Shape> => shapes.map(({ parent, ...rest }) => (parent === "" || parent === undefined ? rest : { ...rest, parent }))

const flowShapes: ReadonlyArray<Shape> = [
	text("flow-title", 0, -150, 900, "Checkout, first pass", 40),
	text("flow-sub", 0, -92, 900, "Four screens. Select a frame and choose Make it real to see it built.", 20, "#868E96"),
	...screen("cart", "1 Cart", 0, inScreen([
		text("cart-h", 30, 40, 260, "Your cart", 32),
		...field("cart-i1", 110, "Trail runners · $120"),
		...field("cart-i2", 172, "Rain shell · $64"),
		{ id: "cart-img", kind: "rect", name: "Image", x: 30, y: 240, w: 260, h: 120, radius: 4, strokes: [{ id: "cart-img-s", color: ink }], strokeWidth: 2 },
		text("cart-total", 30, 384, 260, "Total $184", 22),
		...button("cart-go", 470, "Checkout"),
	])),
	...screen("ship", "2 Shipping", 420, inScreen([
		text("ship-h", 30, 40, 260, "Shipping", 32),
		...field("ship-name", 110, "Full name"),
		...field("ship-addr", 172, "Street address"),
		...field("ship-city", 234, "City", 150),
		...field("ship-zip", 234, "ZIP", 96, 194),
		...button("ship-go", 470, "Continue"),
	])),
	...screen("pay", "3 Payment", 840, inScreen([
		text("pay-h", 30, 40, 260, "Payment", 32),
		...field("pay-card", 110, "Card number"),
		...field("pay-exp", 172, "MM / YY", 124),
		...field("pay-cvc", 172, "CVC", 124, 166),
		text("pay-note", 30, 250, 260, "Your card is charged when the order ships.", 16, "#868E96"),
		...button("pay-go", 470, "Pay $184"),
	])),
	...screen("done", "4 Order placed", 1260, inScreen([
		{ id: "done-ok", kind: "ellipse", name: "Check", x: 110, y: 90, w: 100, h: 100, strokes: [{ id: "done-ok-s", color: "#2F9E44" }], strokeWidth: 3 },
		text("done-h", 30, 220, 260, "Order placed", 32, ink, "center"),
		text("done-p", 30, 280, 260, "We emailed your receipt.", 18, "#868E96", "center"),
		...button("done-go", 470, "Track order"),
	])),
	arrow("go1", "cart-go", "ship", { route: "curved" }),
	arrow("go2", "ship-go", "pay", { route: "curved" }),
	arrow("go3", "pay-go", "done", { route: "curved", text: "paid", font: font(16, "center") }),
	text("ask", 900, 640, 260, "make this green", 24, "#E03131"),
	arrow("ask-a", "ask", "pay-go", { strokes: [{ id: "ask-a-s", color: "#E03131" }] }),
	note("flow-q", 450, 640, "Ask for email before shipping?", yellow),
]

// --- people ---------------------------------------------------------------------------------------

export const members: ReadonlyArray<BoardMember> = [
	{ id: "ravi", name: "Ravi Menon", kind: "person", color: "#E8590C" },
	{ id: "ines", name: "Ines Carvalho", kind: "person", color: "#2F9E44" },
	{ id: "jae", name: "Jae Park", kind: "person", color: "#7048E8" },
]
export const me: BoardMember = { id: "tomasz", name: "Tomasz Nowak", kind: "person", color: "#1971C2" }

const minutesAgo = (n: number) => new Date(Date.parse(sampleNow) - n * 60_000).toISOString()
const person = (m: BoardMember) => ({ id: m.id, name: m.name, kind: m.kind })

const retroThreads: ReadonlyArray<BoardThread> = [
	{ id: "t-flaky", x: 668, y: 130, shape: "i1", comments: [
		{ id: "c1", actor: person(members[1]!), body: "Three of the five failures were the same date test.", at: minutesAgo(12) },
		{ id: "c1b", actor: person(members[0]!), body: "Let's quarantine it and file a fix for next sprint.", at: minutesAgo(9) },
	] },
	{ id: "t-rollout", x: 1002, y: 762, shape: "f-ship", comments: [
		{ id: "c2", actor: person(members[2]!), body: "Should staged rollout start at 5% or 10%?", at: minutesAgo(6) },
	] },
]

const flowThreads: ReadonlyArray<BoardThread> = [
	{ id: "t-pay", x: 1140, y: 520, shape: "pay-go", comments: [
		{ id: "c3", actor: person(members[0]!), body: "Can the button say the total? People check it twice here.", at: minutesAgo(20) },
	] },
]

export const seedBoards: ReadonlyArray<Board> = [
	{ id: "retro", name: "Sprint 14 retro", team: "Mobile", shapes: retroShapes, threads: retroThreads, members, me, sketch: true, access: "edit", library: [], folder: "rituals", edited: minutesAgo(12), owner: me.id },
	{ id: "checkout", name: "Checkout flow", team: "Mobile", shapes: flowShapes, threads: flowThreads, members, me, sketch: true, access: "view", library: [], folder: "mobile", edited: minutesAgo(20), owner: members[0]!.id },
	{ id: "offsite", name: "Offsite agenda", team: "Mobile", shapes: [], threads: [], members, me, sketch: true, access: "edit", library: [], folder: null, trashed: true, edited: minutesAgo(60 * 24 * 12), owner: me.id },
]

/** The team's board folders. */
export const seedBoardFolders: ReadonlyArray<{ readonly id: string; readonly name: string }> = [
	{ id: "rituals", name: "Team rituals" },
	{ id: "mobile", name: "Mobile app" },
]

/** The board the app opens first. */
export const firstBoard = "retro"
