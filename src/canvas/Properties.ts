import { type CanvasChange, indexScene, patch, resizeChanges, type SceneIndex, type Shape, type ShapePatch } from "./Scene.ts"

// A layer's numbers as a properties panel shows and edits them, host-free: X and Y from its parent's
// corner, size, turn, opacity in percent, corner radius, auto-layout gap and stroke weight. The
// browser's inspector and the phone's (native/canvas/Properties.ts) read and write them alike.

export type PropertyField = "x" | "y" | "w" | "h" | "rotation" | "opacity" | "radius" | "gap" | "strokeWidth"

/** What a field shows for a layer, or null when it doesn't apply: a gap without auto layout. */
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
		case "strokeWidth":
			return (shape.strokes ?? []).length === 0 ? null : shape.strokeWidth ?? 1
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
		if (current === null && field === "gap") return null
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
			case "strokeWidth":
				return { strokeWidth: Math.max(0, value) }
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
