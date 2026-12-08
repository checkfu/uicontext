import { elbowPoints, type Point } from "../../../canvas/Geometry.ts"
import { connectorEnds, connectorVia, indexScene, type Shape } from "../../../canvas/Scene.ts"
import { sketchFonts } from "../../../canvas/Sketch.ts"
import { formatNumber } from "../../../domain/Format.ts"

// "Make this a diagram": a short description becomes a flowchart of shapes joined by bound arrows.
// Write steps joined by arrows, one chain per line; a step that ends in "?" is a decision, and
// "yes:" or "no:" before a step labels the arrow into it.
//
//   Open the app -> Signed in? -> yes: Home feed
//   Signed in? -> no: Sign up -> Verify email -> Home feed
//
// Steps with the same words are one step, so chains join up. The layout is layered left to right by
// each step's longest path from the start; arrows that go back run under it. It's pure and
// deterministic: the same words always draw the same diagram, which the board previews before
// anyone accepts it.

export interface DiagramStep {
	readonly key: string
	readonly text: string
	readonly decision: boolean
}

export interface DiagramLink {
	readonly from: string
	readonly to: string
	readonly label: string
}

export interface Diagram {
	readonly steps: ReadonlyArray<DiagramStep>
	readonly links: ReadonlyArray<DiagramLink>
}

const splitter = /\s*(?:->|→|=>|\bthen\b|;)\s*/iu

const tidy = (text: string) => {
	const t = text.trim().replace(/\s+/gu, " ").replace(/[.,]+$/u, "")
	return t.length === 0 ? t : t[0]!.toUpperCase() + t.slice(1)
}

/** The steps and links a description names. */
export const parseDiagram = (description: string): Diagram => {
	const steps = new Map<string, DiagramStep>()
	const links: Array<DiagramLink> = []
	const seen = new Set<string>()
	const chains = description.split(/\n+/u).map((line) => line.trim()).filter((line) => line !== "")
	// a single sentence-y line with no arrows reads as steps in order
	const lines = chains.length === 1 && !splitter.test(chains[0]!) ? [chains[0]!.split(/\.\s+|,\s*/u).join(" -> ")] : chains
	for (const line of lines) {
		let previous: string | null = null
		for (const raw of line.split(splitter)) {
			if (raw.trim() === "") continue
			const labelled = /^(yes|no|ok|fail|pass|else|error|done)\s*[:,-]\s*(.+)$/iu.exec(raw.trim())
			const label = labelled === null ? "" : labelled[1]!.toLowerCase()
			const text = tidy(labelled === null ? raw : labelled[2]!)
			if (text === "") continue
			const key = text.toLowerCase().replace(/\?$/u, "")
			if (!steps.has(key)) steps.set(key, { key, text, decision: text.endsWith("?") })
			if (previous !== null && previous !== key) {
				const id = `${previous}→${key}`
				if (!seen.has(id)) {
					seen.add(id)
					links.push({ from: previous, to: key, label })
				}
			}
			previous = key
		}
	}
	return { steps: [...steps.values()], links }
}

/** The links that loop back to a step already on the path: found by walking from each start in order. */
const backLinks = (diagram: Diagram): ReadonlySet<number> => {
	const back = new Set<number>()
	const state = new Map<string, "open" | "done">()
	const visit = (key: string) => {
		state.set(key, "open")
		diagram.links.forEach((l, i) => {
			if (l.from !== key) return
			const s = state.get(l.to)
			if (s === "open") back.add(i)
			else if (s === undefined) visit(l.to)
		})
		state.set(key, "done")
	}
	const starts = diagram.steps.filter((s) => !diagram.links.some((l) => l.to === s.key))
	for (const s of [...starts, ...diagram.steps]) if (!state.has(s.key)) visit(s.key)
	return back
}

export interface DiagramStyle {
	readonly sketch: boolean
	readonly stroke: string
}

// a step's box, a decision's taller diamond, and the fixed gaps between ranks (columns) and lanes (rows)
const W = 190, H = 84, DH = 116, GAP_X = 120, GAP_Y = 76
const RANK = W + GAP_X, LANE = DH + GAP_Y

const fills = { start: "#D3F9D8", step: "#DBE4FF", decision: "#FFF3BF", end: "#FFE3E3" } as const

type Slot = { readonly rank: number; readonly lane: number }

/**
 * The shapes of a diagram, with its top-left at `origin`. Ids start with `prefix`. A layered layout:
 * each step's rank (column) is its longest path from the start; a decision's "yes" carries on to the
 * right in its lane and its "no" drops to a lane below. Arrows are bound elbows routed around the
 * steps they don't join, and links that loop back run under the diagram. Labels sit on their arrows.
 */
export const diagramShapes = (diagram: Diagram, origin: { readonly x: number; readonly y: number }, prefix: string, style: DiagramStyle): ReadonlyArray<Shape> => {
	if (diagram.steps.length === 0) return []
	const order = new Map(diagram.steps.map((s, i) => [s.key, i]))
	const back = backLinks(diagram)
	const forward = diagram.links.filter((_, i) => !back.has(i))
	// ranks: the longest path over the links that go forward
	const rank = new Map(diagram.steps.map((s) => [s.key, 0]))
	for (let pass = 0; pass < diagram.steps.length; pass++) {
		for (const l of forward) rank.set(l.to, Math.max(rank.get(l.to)!, rank.get(l.from)! + 1))
	}
	// lanes: a step takes its first placed parent's lane, one lower for a "no", or the next free one
	const slots = new Map<string, Slot>()
	const taken = new Set<string>()
	const outgoing = (key: string) => diagram.links.filter((l) => l.from === key)
	const incoming = (key: string) => diagram.links.filter((l) => l.to === key)
	const isNo = (l: DiagramLink) => {
		if (/^(no|fail|else|error)$/u.test(l.label)) return true
		const source = diagram.steps.find((s) => s.key === l.from)
		const siblings = forward.filter((f) => f.from === l.from)
		return source?.decision === true && l.label === "" && siblings.indexOf(l) > 0
	}
	const byRank = [...diagram.steps].sort((a, b) => rank.get(a.key)! - rank.get(b.key)! || order.get(a.key)! - order.get(b.key)!)
	for (const step of byRank) {
		const r = rank.get(step.key)!
		const parent = forward.find((l) => l.to === step.key && slots.has(l.from))
		let lane = parent === undefined ? 0 : slots.get(parent.from)!.lane + (isNo(parent) ? 1 : 0)
		while (taken.has(`${r}:${lane}`)) lane++
		taken.add(`${r}:${lane}`)
		slots.set(step.key, { rank: r, lane })
	}

	const ids = new Map(diagram.steps.map((s, i) => [s.key, `${prefix}-s${i}`]))
	const family = style.sketch ? sketchFonts.hand : sketchFonts.sans
	const nodes: Array<Shape> = []
	const labels: Array<Shape> = []
	const cx = (slot: Slot) => origin.x + slot.rank * RANK + W / 2
	const cy = (slot: Slot) => origin.y + slot.lane * LANE + DH / 2
	for (const step of diagram.steps) {
		const slot = slots.get(step.key)!
		const id = ids.get(step.key)!
		const terminal = !step.decision && (incoming(step.key).length === 0 || outgoing(step.key).length === 0)
		const kind = step.decision ? "diamond" : terminal ? "ellipse" : "rect"
		const fill = step.decision ? fills.decision : incoming(step.key).length === 0 ? fills.start : outgoing(step.key).length === 0 ? fills.end : fills.step
		const h = step.decision ? DH : H
		nodes.push({
			id, kind, name: step.text, x: cx(slot) - W / 2, y: cy(slot) - h / 2, w: W, h, radius: kind === "rect" ? 14 : 0,
			fills: [{ id: `${id}-f`, color: fill }], strokes: [{ id: `${id}-s`, color: style.stroke }], strokeWidth: 2,
			...(style.sketch && { fillStyle: "hachure" as const }),
		})
		labels.push({
			id: `${id}-t`, kind: "text", name: "Label", parent: id, x: cx(slot) - W / 2 + 22, y: cy(slot) - 13, w: W - 44, h: 26,
			text: step.text, fills: [{ id: `${id}-t-f`, color: style.stroke }],
			font: { family, size: step.text.length > 18 ? 15 : 18, weight: 500, lineHeight: 1.3, letterSpacing: 0, align: "center" },
		})
	}

	// routing: try the plainest elbow first and keep the first that crosses no other step
	const index = indexScene(nodes)
	const boxes = nodes.map((n) => ({ id: n.id, x: n.x - 4, y: n.y - 4, w: n.w + 8, h: n.h + 8 }))
	const lanes = Math.max(...[...slots.values()].map((s) => s.lane))
	let under = 0
	const below = () => origin.y + lanes * LANE + DH + GAP_Y / 2 + 30 * under
	const gutterAfter = (r: number) => origin.x + r * RANK + W + GAP_X / 2
	const arrows: Array<Shape> = []
	diagram.links.forEach((link, i) => {
		const u = slots.get(link.from)!, v = slots.get(link.to)!
		const from = ids.get(link.from)!, to = ids.get(link.to)!
		const id = `${prefix}-a${i}`
		const base: Shape = {
			id, kind: "arrow", name: "Arrow", x: origin.x, y: origin.y, w: 0, h: 0, route: "elbow",
			from: { x: 0, y: 0, shape: from }, to: { x: 0, y: 0, shape: to },
			strokes: [{ id: `${id}-s`, color: style.stroke }], strokeWidth: 2,
			...(back.has(i) && { dash: "dashed" as const }),
			...(link.label !== "" && { text: link.label, font: { family, size: 15, weight: 400, lineHeight: 1.25, letterSpacing: 0, align: "center" } }),
		}
		const withVia = (via: ReadonlyArray<Point>): Shape =>
			via.length === 0 ? base : { ...base, points: via.map((p) => [Math.round(p.x - origin.x), Math.round(p.y - origin.y)] as const) }
		const clear = (shape: Shape) => {
			const [a, b] = connectorEnds(index, shape)
			const pts = elbowPoints(a, connectorVia(shape) ?? (shape.route === "elbow" && Math.abs(a.y - b.y) > 0.5 ? [{ x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }] : []), b)
			return pts.slice(1).every((q, k) => boxes.every((box) => box.id === from || box.id === to || !runCrossesBox(pts[k]!, q, box)))
		}
		const candidates: Array<ReadonlyArray<Point>> = []
		const yb = below()
		if (back.has(i)) {
			candidates.push(
				[{ x: cx(u), y: yb }, { x: cx(v), y: yb }],
				[{ x: gutterAfter(u.rank), y: cy(u) }, { x: gutterAfter(u.rank), y: yb }, { x: gutterAfter(v.rank - 1), y: yb }, { x: gutterAfter(v.rank - 1), y: cy(v) }],
			)
		} else {
			const top = origin.y + Math.min(u.lane, v.lane) * LANE - GAP_Y / 2
			if (u.lane === v.lane) candidates.push([])
			if (v.lane > u.lane) candidates.push([{ x: cx(u), y: cy(v) }], [{ x: cx(v), y: cy(u) }])
			if (v.lane < u.lane) candidates.push([{ x: cx(v), y: cy(u) }], [{ x: cx(u), y: cy(v) }])
			candidates.push(
				[{ x: gutterAfter(u.rank), y: cy(u) }, { x: gutterAfter(u.rank), y: cy(v) }],
				[{ x: gutterAfter(v.rank - 1), y: cy(u) }, { x: gutterAfter(v.rank - 1), y: cy(v) }],
				[{ x: cx(u), y: top }, { x: cx(v), y: top }],
				// around the outside: always clear, through the gutters and under every lane
				[{ x: gutterAfter(u.rank), y: cy(u) }, { x: gutterAfter(u.rank), y: yb }, { x: gutterAfter(v.rank - 1), y: yb }, { x: gutterAfter(v.rank - 1), y: cy(v) }],
			)
		}
		const pick = candidates.find((via) => clear(withVia(via))) ?? candidates[candidates.length - 1]!
		// each route under the diagram gets its own level, so loops don't run on top of each other
		if (pick.some((p) => p.y === yb)) under++
		arrows.push(withVia(pick))
	})
	return [...nodes, ...labels, ...arrows]
}

/** Whether the run from p to q enters the box: for checking that arrows go around steps. */
export const runCrossesBox = (p: Point, q: Point, b: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }) => {
	let t0 = 0, t1 = 1
	const dx = q.x - p.x, dy = q.y - p.y
	const edges: ReadonlyArray<readonly [number, number]> = [[-dx, p.x - b.x], [dx, b.x + b.w - p.x], [-dy, p.y - b.y], [dy, b.y + b.h - p.y]]
	for (const [pe, qe] of edges) {
		if (pe === 0) {
			if (qe <= 0) return false
		} else {
			const t = qe / pe
			if (pe < 0) t0 = Math.max(t0, t)
			else t1 = Math.min(t1, t)
			if (t0 >= t1) return false
		}
	}
	return true
}

/** Each arrow of a diagram as the runs it's drawn with, for checking the layout. */
export const arrowRuns = (shapes: ReadonlyArray<Shape>): ReadonlyArray<{ readonly id: string; readonly from: string; readonly to: string; readonly points: ReadonlyArray<Point> }> => {
	const index = indexScene(shapes)
	return shapes.filter((s) => s.kind === "arrow").map((s) => {
		const [a, b] = connectorEnds(index, s)
		const via = connectorVia(s) ?? (Math.abs(a.y - b.y) > 0.5 ? [{ x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }] : [])
		return { id: s.id, from: s.from?.shape ?? "", to: s.to?.shape ?? "", points: elbowPoints(a, via, b) }
	})
}


/** What a diagram adds, in words: "5 shapes and 5 arrows". */
export const diagramSummary = (diagram: Diagram, locale = "en-US") => {
	const count = (n: number, one: string, many: string) => `${formatNumber(n, locale)} ${n === 1 ? one : many}`
	return `${count(diagram.steps.length, "shape", "shapes")} and ${count(diagram.links.length, "arrow", "arrows")}`
}

/** Starting points people can pick instead of typing. */
export const diagramExamples: ReadonlyArray<{ readonly label: string; readonly text: string }> = [
	{ label: "Sign-up flow", text: "Open the app -> Signed in? -> yes: Home feed\nSigned in? -> no: Sign up -> Verify email -> Code correct? -> yes: Home feed\nCode correct? -> no: Resend code -> Verify email" },
	{ label: "Release train", text: "Merge to main -> Build and test -> Tests pass? -> yes: Staged rollout -> 100% of users\nTests pass? -> no: Fix and retry -> Build and test" },
	{ label: "Support ticket", text: "Ticket opened -> Triage -> Bug? -> yes: File an issue -> Reply with a fix\nBug? -> no: Answer from the help center -> Reply with a fix -> Close the ticket" },
]
