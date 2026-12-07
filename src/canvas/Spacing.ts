import type { Box } from "./Geometry.ts"
import { type CanvasChange, isHidden, patch, type SceneIndex, type Shape } from "./Scene.ts"

// An auto-layout frame's spacing, to drag on the canvas: the gap between its children and its four
// paddings. Host-free: the canvas finds the zones to draw and press, and turns a drag into a value.

export type SpacingHandle = "gap" | "pad-top" | "pad-right" | "pad-bottom" | "pad-left"

const handles: ReadonlyArray<string> = ["gap", "pad-top", "pad-right", "pad-bottom", "pad-left"]

/** Whether a pressed handle's name is a spacing handle. */
export const isSpacingHandle = (name: string | null): name is SpacingHandle => name !== null && handles.includes(name)

/** The world areas of a frame's spacing: one per gap between visible children, and one per padding. */
export const spacingZones = (index: SceneIndex, frame: Shape): ReadonlyArray<{ readonly handle: SpacingHandle; readonly box: Box }> => {
	const layout = frame.layout
	if (layout === undefined) return []
	const [top, right, bottom, left] = layout.padding
	const kids = (index.children.get(frame.id) ?? []).filter((k) => !isHidden(index, k))
	const row = layout.direction === "row"
	const inner = { x: frame.x + left, y: frame.y + top, w: frame.w - left - right, h: frame.h - top - bottom }
	const gaps = kids.slice(1).map((k, i) => {
		const a = kids[i]!
		return row
			? { handle: "gap" as const, box: { x: a.x + a.w, y: inner.y, w: k.x - (a.x + a.w), h: inner.h } }
			: { handle: "gap" as const, box: { x: inner.x, y: a.y + a.h, w: inner.w, h: k.y - (a.y + a.h) } }
	})
	return [
		...gaps,
		{ handle: "pad-top", box: { x: inner.x, y: frame.y, w: inner.w, h: top } },
		{ handle: "pad-bottom", box: { x: inner.x, y: frame.y + frame.h - bottom, w: inner.w, h: bottom } },
		{ handle: "pad-left", box: { x: frame.x, y: inner.y, w: left, h: inner.h } },
		{ handle: "pad-right", box: { x: frame.x + frame.w - right, y: inner.y, w: right, h: inner.h } },
	]
}

/** What a spacing handle sets now. */
export const spacingValue = (frame: Shape, handle: SpacingHandle): number => {
	const layout = frame.layout
	if (layout === undefined) return 0
	switch (handle) {
		case "gap": return layout.gap
		case "pad-top": return layout.padding[0]
		case "pad-right": return layout.padding[1]
		case "pad-bottom": return layout.padding[2]
		case "pad-left": return layout.padding[3]
	}
}

/** How far a drag changes a value: a gap grows along the layout, a padding grows into the frame. */
export const spacingDelta = (frame: Shape, handle: SpacingHandle, dx: number, dy: number): number => {
	switch (handle) {
		case "gap": return frame.layout?.direction === "column" ? dy : dx
		case "pad-top": return dy
		case "pad-bottom": return -dy
		case "pad-left": return dx
		case "pad-right": return -dx
	}
}

/** The change that sets a spacing value, whole and not below zero. */
export const spacingChange = (frame: Shape, handle: SpacingHandle, value: number): CanvasChange => {
	const layout = frame.layout!
	const v = Math.max(0, Math.round(value))
	const [t, r, b, l] = layout.padding
	const padding: readonly [number, number, number, number] = handle === "pad-top" ? [v, r, b, l] : handle === "pad-right" ? [t, v, b, l] : handle === "pad-bottom" ? [t, r, v, l] : handle === "pad-left" ? [t, r, b, v] : layout.padding
	return patch([{ id: frame.id, patch: { layout: handle === "gap" ? { ...layout, gap: v } : { ...layout, padding } } }])
}
