import { inFrame, type Shape } from "../../../canvas/Scene.ts"

// The sample whiteboard: the product team mapping how a team starts sharing calendars, three steps
// of sticky notes joined by arrows, and the open questions beside them.

// gray, so the arrows read on a light board and a dark one
const ink = "#868E96"
const font = (size: number, align: "left" | "center" = "left", weight = 400) => ({ family: "Inter", size, weight, lineHeight: 1.35, letterSpacing: 0, align })
const yellow = "#FFEC99", blue = "#A5D8FF", green = "#B2F2BB", pink = "#FCC2D7"

const note = (id: string, parent: string | null, x: number, y: number, text: string, color: string): Shape =>
	({ id, kind: "sticky", name: "Sticky note", ...(parent === null ? {} : { parent }), x, y, w: 176, h: 140, text, fills: [{ id: `${id}-f`, color }], font: font(16, "center") })

const step = (id: string, name: string, x: number, notes: ReadonlyArray<readonly [string, string]>, color: string): ReadonlyArray<Shape> =>
	inFrame({ id, kind: "frame", name, x, y: 0, w: 240, h: 520, fills: [{ id: `${id}-f`, color: "#FFFFFF" }], radius: 8 },
		notes.map(([key, text], i) => note(`${id}-${key}`, id, 32, 40 + i * 160, text, color)))

const arrow = (id: string, from: string, to: string): Shape =>
	({ id, kind: "arrow", name: "Arrow", x: 0, y: 0, w: 0, h: 0, from: { x: 0, y: 0, shape: from }, to: { x: 0, y: 0, shape: to }, route: "straight", strokes: [{ id: `${id}-s`, color: ink }], strokeWidth: 2 })

export const journeyBoard: ReadonlyArray<Shape> = [
	...step("jb-find", "1. Finds it", 0, [["menu", "Sees “Share” on their own calendar"], ["invite", "Gets an invite from a teammate"], ["docs", "Searches the help center"]], yellow),
	...step("jb-share", "2. Shares", 320, [["who", "Picks people, or the whole team"], ["level", "Chooses busy-only or full details"]], blue),
	...step("jb-use", "3. Plans with it", 640, [["overlay", "Overlays a teammate’s week"], ["slot", "Finds a free slot for four"], ["habit", "Opens it every Monday"]], green),
	arrow("jb-a1", "jb-find", "jb-share"),
	arrow("jb-a2", "jb-share", "jb-use"),
	note("jb-q1", null, 960, 40, "Where do busy-only invites land?", pink),
	note("jb-q2", null, 960, 200, "Do admins need to turn it on?", pink),
]
