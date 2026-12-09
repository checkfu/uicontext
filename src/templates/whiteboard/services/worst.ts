import { inFrame, type Shape } from "../../../canvas/Scene.ts"
import { sketchFonts } from "../../../canvas/Sketch.ts"
import { sampleNow } from "../../shared/clock.ts"
import type { Board, BoardMember, BoardThread } from "../domain/Board.ts"
import { me, members } from "./seed.ts"

// The edge case (`?fixture=edge` or `worst` in development), first in the list: a board named far past
// any title bar, notes holding one unbroken word, emoji built from several, Arabic and Hebrew mixed
// with English, an empty note and a 2,000-character one, a pile of 200 vote dots, a speck and a frame
// wider than the screen, a note far off in a corner, an arrow whose end was deleted, a thread of 40
// comments, and a dozen people, some with names as long as the board's. Delete it with seed.ts.

const long = "Quarterly planning — every team's bets, the risks we already know about, and what we're saying no to this time"
const word = "Pneumonoultramicroscopicsilicovolcanoconiosis_roadmap_v2_final_FINAL_approved"
const emoji = "👨‍👩‍👧‍👦 Family plan 🏳️‍🌈 sharing 👋🏽👋🏿 🧑🏾‍💻"
const arabic = "خطة الربع القادم — الأولويات والمخاطر"
const hebrew = "תכנון רבעוני — Q3 roadmap, גרסה 3"
const essay = Array.from({ length: 20 }, (_, i) => `Point ${i + 1}: we keep shipping the onboarding change behind a flag until the numbers settle, then roll it out to everyone at once.`).join(" ")

const ink = "#1E1E1E"
const font = (size: number) => ({ family: sketchFonts.hand, size, weight: 400, lineHeight: 1.35, letterSpacing: 0, align: "center" as const })
const note = (id: string, x: number, y: number, text: string, color = "#FFEC99", w = 180, h = 180): Shape =>
	({ id, kind: "sticky", name: "Sticky note", x, y, w, h, text, fills: [{ id: `${id}-f`, color }], font: font(20) })

const notes: ReadonlyArray<Shape> = [
	note("e-long", 40, 80, long),
	note("e-word", 240, 80, word, "#A5D8FF"),
	note("e-emoji", 440, 80, emoji, "#FCC2D7"),
	note("e-arabic", 640, 80, arabic, "#B2F2BB"),
	note("e-hebrew", 840, 80, hebrew, "#FFD8A8"),
	note("e-empty", 1040, 80, ""),
	note("e-essay", 40, 300, essay, "#FFEC99", 380, 380),
]

// two hundred votes dropped on one note
const dots: ReadonlyArray<Shape> = Array.from({ length: 200 }, (_, i) => ({
	id: `e-dot-${i}`, kind: "ellipse", name: "Vote dot", x: 470 + (i % 20) * 7, y: 330 + Math.floor(i / 20) * 7, w: 22, h: 22, fills: [{ id: `e-dot-${i}-f`, color: "#E03131" }],
}))

const shapes: ReadonlyArray<Shape> = [
	...inFrame({ id: "e-frame", kind: "frame", name: long, x: 0, y: 0, w: 1260, h: 720, fills: [{ id: "e-frame-f", color: "#FFFFFF" }], radius: 8 }, notes),
	...dots,
	// a speck, and a frame wider than any screen
	{ id: "e-speck", kind: "rect", name: "Speck", x: 1400, y: 40, w: 1, h: 1, fills: [{ id: "e-speck-f", color: ink }] },
	{ id: "e-wide", kind: "frame", name: word, x: 0, y: 900, w: 12_000, h: 600, fills: [{ id: "e-wide-f", color: "#F8F9FA" }], radius: 8 },
	// left far off in a corner
	note("e-far", 48_000, -36_000, "Did anyone find this one?"),
	// its end was deleted: it keeps the place it pointed at
	{ id: "e-orphan", kind: "arrow", name: "Arrow", x: 0, y: 0, w: 0, h: 0, from: { x: 0, y: 0, shape: "e-long" }, to: { x: 1500, y: 600, shape: "e-deleted" }, route: "straight", strokes: [{ id: "e-orphan-s", color: ink }], strokeWidth: 2 },
]

const people: ReadonlyArray<BoardMember> = [
	...members,
	{ id: "w-long", name: "Maximiliana Alexandrovna Konstantinopolskaya-Wolfeschlegelsteinhausen", kind: "person", color: "#C2255C" },
	{ id: "w-emoji", name: "🦊 Kit 🧑🏽‍🚀", kind: "person", color: "#0C8599" },
	{ id: "w-arabic", name: "نور الهدى", kind: "person", color: "#5F3DC4" },
	{ id: "w-hebrew", name: "יעל כהן", kind: "person", color: "#E67700" },
	{ id: "w-bot", name: "Planning assistant", kind: "agent", color: "#495057" },
	...Array.from({ length: 4 }, (_, i): BoardMember => ({ id: `w-${i}`, name: `Guest ${i + 1}`, kind: "person", color: ["#2B8A3E", "#1864AB", "#862E9C", "#D9480F"][i]! })),
]

const minutesAgo = (n: number) => new Date(Date.parse(sampleNow) - n * 60_000).toISOString()

const threads: ReadonlyArray<BoardThread> = [
	{ id: "e-t-long", x: 230, y: 90, shape: "e-word", comments: Array.from({ length: 40 }, (_, i) => {
		const who = people[i % people.length]!
		return { id: `e-c-${i}`, actor: { id: who.id, name: who.name, kind: who.kind }, body: i === 0 ? essay : i % 7 === 3 ? `${word} ${emoji}` : `Reply ${i + 1}: ${i % 2 === 0 ? arabic : "agreed, let's move it to next quarter"}`, at: minutesAgo(400 - i * 10) }
	}) },
	// pinned to a note that was deleted since
	{ id: "e-t-gone", x: 1500, y: 600, shape: null, comments: [{ id: "e-c-gone", actor: { id: people[4]!.id, name: people[4]!.name, kind: "person" }, body: hebrew, at: minutesAgo(3) }] },
]

/** A board with every hard case at once, and one with an empty name in a folder named far past its card. */
export const worstBoards: ReadonlyArray<Board> = [
	{ id: "edge", name: long, team: long, shapes, threads, members: people, me, sketch: true, access: "edit", library: [], folder: "w-folder", edited: minutesAgo(2), owner: me.id },
	{ id: "edge-empty", name: emoji, team: "Mobile", shapes: [], threads: [], members: people, me, sketch: false, access: "view", library: [], folder: "w-folder", edited: minutesAgo(60 * 24 * 400), owner: people[3]!.id },
]

export const worstBoardFolders: ReadonlyArray<{ readonly id: string; readonly name: string }> = [{ id: "w-folder", name: `${long} ${arabic}` }]
