import { defaultGrid, type GridPattern, setGridField } from "./LayoutGrid.ts"
import { type CanvasChange, indexScene, patch, resizeChanges, type SceneIndex, type Shape, type ShapePatch } from "./Scene.ts"

// A layer's numbers as a properties panel shows and edits them, host-free: X and Y from its parent's
// corner, size, turn, opacity in percent, corner radius, auto-layout gap and padding, stroke weight, and a
// frame's first layout grid. The
// browser's inspector and the phone's (native/canvas/Properties.ts) read and write them alike.

export type PropertyField = "x" | "y" | "w" | "h" | "rotation" | "opacity" | "radius" | "gap" | PaddingField | "strokeWidth" | GridField

/** A frame's first layout grid: columns or rows take a count, gutter and margin; a square grid its cell size. */
export type GridField = "gridCount" | "gridGutter" | "gridMargin" | "gridSize"
const gridKeys = { gridCount: "count", gridGutter: "gutter", gridMargin: "margin", gridSize: "size" } as const
const isGrid = (field: PropertyField): field is GridField => field in gridKeys

/** An auto-layout frame's padding, one side each: top, right, bottom, left as the layout keeps them. */
export type PaddingField = "padTop" | "padRight" | "padBottom" | "padLeft"
const paddingSides: ReadonlyArray<PaddingField> = ["padTop", "padRight", "padBottom", "padLeft"]
const isPadding = (field: PropertyField): field is PaddingField => (paddingSides as ReadonlyArray<string>).includes(field)

/** What a field shows for a layer, or null when it doesn't apply: a gap or padding without auto layout. */
export const fieldValue = (index: SceneIndex, shape: Shape, field: PropertyField): number | null => {
	const parent = shape.parent === undefined || shape.parent === null ? undefined : index.byId.get(shape.parent)
	switch (field) {
		case "x":
		case "y":
			return shape[field] - (parent?.[field] ?? 0)
		case "w":
		case "h":
			return shape[field]
		case "rotation":
			return shape.rotation ?? 0
		case "opacity":
			return Math.round((shape.opacity ?? 1) * 100)
		case "radius":
			return shape.kind === "rect" || shape.kind === "frame" || shape.kind === "component" || shape.kind === "instance" || shape.kind === "image" ? shape.radius ?? 0 : null
		case "gap":
			return shape.layout === undefined ? null : shape.layout.gap
		case "padTop":
		case "padRight":
		case "padBottom":
		case "padLeft":
			return shape.layout === undefined ? null : shape.layout.padding[paddingSides.indexOf(field)]!
		case "strokeWidth":
			return (shape.strokes ?? []).length === 0 ? null : shape.strokeWidth ?? 1
		case "gridCount":
		case "gridGutter":
		case "gridMargin":
		case "gridSize": {
			const grid = shape.grids?.[0]
			if (grid === undefined || (field === "gridSize") !== (grid.pattern === "grid")) return null
			return grid[gridKeys[field]]
		}
	}
}

/**
 * The changes that set a field on layers: `next` gets what the field shows for each (X from its
 * parent, opacity in percent) and returns the new value. A resize follows its children's constraints.
 */
export const fieldChanges = (shapes: ReadonlyArray<Shape>, ids: ReadonlyArray<string>, field: PropertyField, next: (current: number) => number): ReadonlyArray<CanvasChange> => {
	const index = indexScene(shapes)
	const layers = ids.flatMap((id) => index.byId.get(id) ?? [])
	const box = (s: Shape) => ({ x: s.x, y: s.y, w: s.w, h: s.h })
	if (field === "x" || field === "y") {
		return layers.map((s) => {
			const to = next(fieldValue(index, s, field)!) + (s[field] - fieldValue(index, s, field)!)
			return resizeChanges(shapes, [s.id], box(s), { ...box(s), [field]: to })
		})
	}
	if (field === "w" || field === "h") return layers.map((s) => resizeChanges(shapes, [s.id], box(s), { ...box(s), [field]: Math.max(1, next(s[field])) }))
	const patchOf = (s: Shape): ShapePatch | null => {
		const current = fieldValue(index, s, field)
		if (current === null && (field === "gap" || isPadding(field) || isGrid(field))) return null
		const value = next(current ?? (field === "strokeWidth" ? s.strokeWidth ?? 1 : 0))
		switch (field) {
			case "opacity":
				return { opacity: Math.min(1, Math.max(0, value / 100)) }
			case "rotation":
				return { rotation: value }
			case "radius":
				return { radius: Math.max(0, value) }
			case "gap":
				return s.layout === undefined ? null : { layout: { ...s.layout, gap: Math.max(0, value) } }
			case "padTop":
			case "padRight":
			case "padBottom":
			case "padLeft": {
				if (s.layout === undefined) return null
				const [top, right, bottom, left] = s.layout.padding
				const v = Math.max(0, value)
				return { layout: { ...s.layout, padding: [field === "padTop" ? v : top, field === "padRight" ? v : right, field === "padBottom" ? v : bottom, field === "padLeft" ? v : left] } }
			}
			case "strokeWidth":
				return { strokeWidth: Math.max(0, value) }
			case "gridCount":
			case "gridGutter":
			case "gridMargin":
			case "gridSize": {
				const [first, ...rest] = s.grids ?? []
				return first === undefined ? null : { grids: [setGridField(first, gridKeys[field], value), ...rest] }
			}
		}
	}
	const patches = layers.flatMap((s) => {
		const p = patchOf(s)
		return p === null ? [] : [{ id: s.id, patch: p }]
	})
	return patches.length === 0 ? [] : [patch(patches)]
}

/** The changes that paint layers with one solid fill: the top visible fill takes the color, or one is added. */
export const fillChanges = (shapes: ReadonlyArray<Shape>, ids: ReadonlyArray<string>, color: string): ReadonlyArray<CanvasChange> => {
	const index = indexScene(shapes)
	const patches = ids.flatMap((id) => {
		const s = index.byId.get(id)
		if (s === undefined) return []
		const fills = s.fills ?? []
		const top = fills.map((f, i) => [f, i] as const).filter(([f]) => f.visible !== false).at(-1)
		const next = top === undefined ? [...fills, { id: `${s.id}-fill`, color }] : fills.map((f, i) => (i === top[1] ? { ...f, color } : f))
		return [{ id, patch: { fills: next } }]
	})
	return patches.length === 0 ? [] : [patch(patches)]
}

/** The first layout grid's pattern on each frame, or none: the others it keeps. */
export const gridPatternOf = (shape: Shape): GridPattern | null => shape.grids?.[0]?.pattern ?? null

/** The changes that give frames a layout grid of `pattern` (their first grid changes, or one is added), or take every grid away. */
export const gridChanges = (shapes: ReadonlyArray<Shape>, ids: ReadonlyArray<string>, pattern: GridPattern | null): ReadonlyArray<CanvasChange> => {
	const index = indexScene(shapes)
	const patches = ids.flatMap((id) => {
		const s = index.byId.get(id)
		if (s === undefined || (s.kind !== "frame" && s.kind !== "component")) return []
		if (pattern === null) return s.grids === undefined ? [] : [{ id, patch: { grids: [] } }]
		const [first, ...rest] = s.grids ?? []
		return [{ id, patch: { grids: [{ ...(first ?? defaultGrid(`${id}-grid`, s)), pattern, visible: true }, ...rest] } }]
	})
	return patches.length === 0 ? [] : [patch(patches)]
}
