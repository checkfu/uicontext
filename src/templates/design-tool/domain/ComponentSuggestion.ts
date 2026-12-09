import { Schema } from "effect"
import { applyChanges, type CanvasChange, create, indexScene, isHidden, remove, reparent, type Shape } from "../../../canvas/Scene.ts"
import { instanceShapes, toComponent } from "../components/instances.ts"

// Components a reviewer suggests: frames drawn the same way more than once, by hand. Accepting one
// makes the first a main component and puts an instance where each other one stood, each keeping
// what it showed (its text, its colors) as overrides. The agent suggests; a person accepts or
// dismisses, once.

export const ComponentSuggestion = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the frame that becomes the main component */
	layer: Schema.String,
	name: Schema.String,
	/** the other frames drawn the same way, which become its instances */
	repeats: Schema.Array(Schema.String),
	/** the layers inside whose look differs between them: what each instance overrides */
	differs: Schema.Array(Schema.String),
	reason: Schema.String,
})
export type ComponentSuggestion = typeof ComponentSuggestion.Type

// what an instance's layer may show differently from its main
const looks = ["text", "fills", "strokes", "strokeWidth", "opacity", "hidden", "font", "radius", "effects"] as const
const lookOf = (s: Shape) => JSON.stringify(looks.map((k) => s[k] ?? null))
const round = (n: number) => Math.round(n)

/** How a frame is drawn, apart from what it shows: its size, and each layer's kind, name, place and size. */
const layoutOf = (frame: Shape, kids: ReadonlyArray<Shape>) =>
	[`${round(frame.w)}x${round(frame.h)}`, ...kids.map((k) => `${k.kind}:${k.name}:${round(k.x - frame.x)},${round(k.y - frame.y)}:${round(k.w)}x${round(k.h)}`)].join("|")

/**
 * Frames on a page drawn the same way two or more times, as suggestions: plain frames (not artboards,
 * components or instances, and not inside one) whose layers are all flat. Ids start with `prefix`.
 */
export const suggestComponents = (shapes: ReadonlyArray<Shape>, prefix: string): ReadonlyArray<ComponentSuggestion> => {
	const index = indexScene(shapes)
	const insideComponent = (s: Shape): boolean => {
		for (let p = s.parent ?? null; p !== null;) {
			const parent = index.byId.get(p)
			if (parent === undefined) return false
			if (parent.kind === "component" || parent.kind === "instance") return true
			p = parent.parent ?? null
		}
		return false
	}
	const groups = new Map<string, Array<Shape>>()
	for (const frame of shapes) {
		if (frame.kind !== "frame" || frame.componentSet === true || (frame.parent ?? null) === null || isHidden(index, frame) || insideComponent(frame)) continue
		const kids = index.children.get(frame.id) ?? []
		if (kids.length < 2 || kids.some((k) => (index.children.get(k.id) ?? []).length > 0)) continue
		const key = layoutOf(frame, kids)
		groups.set(key, [...(groups.get(key) ?? []), frame])
	}
	return [...groups.values()].filter((g) => g.length >= 2).map((group, i) => {
		const [main, ...repeats] = group as [Shape, ...Array<Shape>]
		const kids = index.children.get(main.id) ?? []
		const differs = kids.filter((k) => group.some((f) => { const twin = (index.children.get(f.id) ?? []).find((x) => x.name === k.name); return twin !== undefined && lookOf(twin) !== lookOf(k) })).map((k) => k.name)
		const name = main.name
		return {
			id: `${prefix}c${i}`,
			layer: main.id,
			name,
			repeats: repeats.map((r) => r.id),
			differs,
			reason: `${group.length} frames are drawn the same way by hand${differs.length === 0 ? "" : `; ${differs.join(", ")} change between them`}. As one component, a change to it reaches them all.`,
		}
	})
}

/**
 * Accepting a suggestion: its frame becomes a main component in place, and each repeat is swapped for
 * an instance where it stood, keeping its look as overrides. One undo step. Instance ids start with
 * `idPrefix`.
 */
export const adoptComponent = (shapes: ReadonlyArray<Shape>, suggestion: ComponentSuggestion, idPrefix: string): ReadonlyArray<CanvasChange> => {
	const index = indexScene(shapes)
	if (!index.byId.has(suggestion.layer)) return []
	const made = toComponent(shapes, suggestion.layer, `${idPrefix}main`)
	if (made.changes.length === 0) return []
	let after = applyChanges(shapes, made.changes)
	const changes: Array<CanvasChange> = [...made.changes]
	suggestion.repeats.forEach((id, i) => {
		const repeat = index.byId.get(id)
		if (repeat === undefined) return
		const kids = index.children.get(id) ?? []
		const parent = repeat.parent ?? null
		const siblings = (indexScene(after).children.get(parent) ?? []).map((s) => s.id)
		const next = siblings[siblings.indexOf(id) + 1] ?? null
		const instance = `${idPrefix}${i}`
		const copies = instanceShapes(after, made.id, instance, repeat.x, repeat.y, parent, {}, repeat.w).map((copy) => {
			const was = copy.id === instance ? undefined : kids.find((k) => k.name === copy.name)
			if (was === undefined) return copy.id === instance ? { ...copy, name: repeat.name } : copy
			const look = Object.fromEntries(looks.flatMap((k) => (was[k] === undefined ? [] : [[k, was[k]]])))
			return { ...copy, ...look }
		})
		const step = [remove([id]), create(copies), reparent([instance], parent, next)]
		after = applyChanges(after, step)
		changes.push(...step)
	})
	return changes
}
