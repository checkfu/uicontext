import { nearSegment, type Point } from "./Geometry.ts"
import type { PathNode, VectorPath } from "./Scene.ts"

// Vector paths, as the pen tool draws them: nodes joined by straight runs or cubic curves, open or
// closed. Pure and host-free: the browser's canvas, the phone's and the SVG export draw the same
// `d`, and hit-testing reads the same curve.

const n2 = (v: number) => Math.round(v * 100) / 100

const handle = (node: PathNode, side: "in" | "out"): Point => {
	const h = node[side]
	return h === undefined ? { x: node.x, y: node.y } : { x: node.x + h.x, y: node.y + h.y }
}

/** The runs of a path, each from one node to the next: its ends and the two control points. */
const segments = (path: VectorPath) => {
	const { nodes } = path
	const count = path.closed ? nodes.length : nodes.length - 1
	return Array.from({ length: Math.max(0, count) }, (_, i) => {
		const a = nodes[i]!, b = nodes[(i + 1) % nodes.length]!
		return { a, b, c1: handle(a, "out"), c2: handle(b, "in"), curved: a.out !== undefined || b.in !== undefined }
	})
}

/** SVG path data, in the shape's own units, from its corner. */
export const pathData = (path: VectorPath): string => {
	const first = path.nodes[0]
	if (first === undefined) return ""
	const all = segments(path)
	// Z draws a closed path's last straight run back to the start
	const shown = path.closed && all.length > 0 && !all[all.length - 1]!.curved ? all.slice(0, -1) : all
	const runs = shown.map(({ b, c1, c2, curved }) =>
		curved ? `C${n2(c1.x)} ${n2(c1.y)} ${n2(c2.x)} ${n2(c2.y)} ${n2(b.x)} ${n2(b.y)}` : `L${n2(b.x)} ${n2(b.y)}`)
	return `M${n2(first.x)} ${n2(first.y)}${runs.length > 0 ? ` ${runs.join(" ")}` : ""}${path.closed ? " Z" : ""}`
}

/** The path as points close enough to the curve for hit-testing and bounds. */
export const flattenPath = (path: VectorPath, steps = 16): ReadonlyArray<Point> => {
	const first = path.nodes[0]
	if (first === undefined) return []
	const out: Array<Point> = [{ x: first.x, y: first.y }]
	for (const { a, b, c1, c2, curved } of segments(path)) {
		if (!curved) {
			out.push({ x: b.x, y: b.y })
			continue
		}
		for (let i = 1; i <= steps; i++) {
			const t = i / steps, u = 1 - t
			out.push({
				x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
				y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
			})
		}
	}
	return out
}

/** The box the drawn curve fills, not its handles. */
export const pathBounds = (path: VectorPath) => {
	const pts = flattenPath(path, 32)
	if (pts.length === 0) return { x: 0, y: 0, w: 0, h: 0 }
	const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y)
	const x = Math.min(...xs), y = Math.min(...ys)
	return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** Nodes in the world, moved so the shape's corner is at the curve's top left: the shape to create. */
export const placePath = (path: VectorPath) => {
	const b = pathBounds(path)
	const x = Math.floor(b.x), y = Math.floor(b.y)
	return {
		x, y, w: Math.max(1, Math.ceil(b.x + b.w) - x), h: Math.max(1, Math.ceil(b.y + b.h) - y),
		path: { ...path, nodes: path.nodes.map((n) => ({ ...n, x: n2(n.x - x), y: n2(n.y - y) })) },
	}
}

const inside = (pts: ReadonlyArray<Point>, p: Point) => {
	let hit = false
	for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
		const a = pts[i]!, b = pts[j]!
		if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit
	}
	return hit
}

/**
 * Whether a point, in the shape's own units, lands on the path: within `reach` of its line, or
 * inside it when it's closed and filled.
 */
export const hitsPath = (path: VectorPath, p: Point, reach: number, filled: boolean): boolean => {
	const pts = flattenPath(path)
	for (let i = 1; i < pts.length; i++) if (nearSegment(p, pts[i - 1]!, pts[i]!, reach)) return true
	return path.closed && filled && pts.length > 2 && inside(pts, p)
}

/** The node a press lands on, by index, within `reach`; -1 for none. */
export const nodeAt = (nodes: ReadonlyArray<PathNode>, p: Point, reach: number) =>
	nodes.findIndex((n) => Math.hypot(n.x - p.x, n.y - p.y) <= reach)

/** A node whose handles mirror: dragged out to `to`, the curve leaves towards it and arrives from the other side. */
export const smoothNode = (node: PathNode, to: Point): PathNode => {
	const dx = to.x - node.x, dy = to.y - node.y
	if (Math.hypot(dx, dy) < 0.5) return { x: node.x, y: node.y }
	return { x: node.x, y: node.y, out: { x: dx, y: dy }, in: { x: -dx, y: -dy } }
}
