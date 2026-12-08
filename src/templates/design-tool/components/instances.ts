import { Schema } from "effect"
import { type CanvasChange, create, descendantsOf, indexScene, patch, remove, reparent, type Shape, type ShapePatch } from "../../../canvas/Scene.ts"

// Components and instances: an instance copies its main component's layers, keeping the text people
// typed into it. Swapping a variant copies the new main's layers in; reset copies the current main
// again; detach turns the instance into a plain frame.

/**
 * What a main's layer and its copies share in their ids: "name" for "habit-card-name" in
 * "habit-card", the whole id for a layer added later under another name.
 */
const keyOf = (mainId: string, childId: string) =>
	childId.startsWith(mainId) && (childId[mainId.length] === "-" || childId[mainId.length] === ":") ? childId.slice(mainId.length + 1) : childId
/** The id of a main's layer copied into an instance. */
export const copyId = (instanceId: string, mainId: string, childId: string) => `${instanceId}:${keyOf(mainId, childId)}`

/** The component set a main component belongs to, and every variant in it. */
export const variantsOf = (all: ReadonlyArray<Shape>, mainId: string) => {
	const main = all.find((s) => s.id === mainId)
	if (main === undefined || main.parent === undefined || main.parent === null) return null
	const set = all.find((s) => s.id === main.parent && s.componentSet === true)
	if (set === undefined) return null
	const members = all.filter((s) => s.parent === set.id && s.kind === "component")
	const props = new Map<string, Array<string>>()
	for (const m of members) for (const [k, v] of Object.entries(m.variant ?? {})) {
		const list = props.get(k) ?? []
		if (!list.includes(v)) list.push(v)
		props.set(k, list)
	}
	return { set, main, members, props: [...props.entries()] as ReadonlyArray<readonly [string, ReadonlyArray<string>]> }
}

/** The member whose variant matches `main`'s with one property changed. */
export const variantWith = (all: ReadonlyArray<Shape>, mainId: string, prop: string, value: string) => {
	const v = variantsOf(all, mainId)
	if (v === null) return undefined
	const want = { ...(v.main.variant ?? {}), [prop]: value }
	return v.members.find((m) => Object.entries(want).every(([k, x]) => m.variant?.[k] === x))
}

/** Replaces an instance's layers with a copy of `main`'s, keeping text overrides by layer name. */
export const reinstance = (scene: ReadonlyArray<Shape>, all: ReadonlyArray<Shape>, instanceId: string, mainId: string): ReadonlyArray<CanvasChange> => {
	const index = indexScene(scene)
	const instance = index.byId.get(instanceId)
	const main = all.find((s) => s.id === mainId)
	if (instance === undefined || main === undefined) return []
	const old = index.children.get(instanceId) ?? []
	const texts = new Map(old.filter((k) => k.text !== undefined).map((k) => [k.name, k.text!]))
	const kids = all.filter((s) => s.parent === mainId)
	const fixedWidth = instance.sizingW === "fill" || (instance.w !== main.w && instance.kind === "instance")
	const w = fixedWidth ? instance.w : main.w
	const copies = kids.map((k) => ({
		...k,
		id: copyId(instanceId, mainId, k.id),
		parent: instanceId,
		x: instance.x + (k.x - main.x),
		y: instance.y + (k.y - main.y),
		...(k.sizingW === "fill" && { w: w - (k.x - main.x) * 2 }),
		...(texts.has(k.name) && { text: texts.get(k.name)! }),
	}))
	return [
		remove(old.map((k) => k.id)),
		patch([{ id: instanceId, patch: {
			component: mainId, w, h: main.h, radius: main.radius ?? 0, fills: main.fills ?? [], strokes: main.strokes ?? [],
			strokeWidth: main.strokeWidth ?? 1, effects: main.effects ?? [], ...(main.layout !== undefined && { layout: main.layout }),
		} }]),
		create(copies),
	]
}

export const detach = (scene: ReadonlyArray<Shape>, instanceId: string): ReadonlyArray<CanvasChange> => {
	const index = indexScene(scene)
	const instance = index.byId.get(instanceId)
	if (instance === undefined || instance.kind !== "instance") return []
	const parent = instance.parent ?? null
	const siblings = (index.children.get(parent) ?? []).map((s) => s.id)
	const next = siblings[siblings.indexOf(instanceId) + 1] ?? null
	// a kind can't be patched: the frame replaces the instance, with the same id, layers and place
	return [
		remove([instanceId]),
		create([{ ...instance, kind: "frame", component: undefined }, ...descendantsOf(index, instanceId)]),
		reparent([instanceId], parent, next),
	]
}

/**
 * A new instance of `mainId` at (x, y): the main's layers copied under `id`, with text overrides by
 * layer name and an optional width that stretches the layers set to fill.
 */
export const instanceShapes = (
	all: ReadonlyArray<Shape>, mainId: string, id: string, x: number, y: number, parent: string | null,
	overrides: Readonly<Record<string, string>> = {}, w?: number,
): ReadonlyArray<Shape> => {
	const main = all.find((s) => s.id === mainId)
	if (main === undefined) return []
	const set = all.find((s) => s.id === main.parent && s.componentSet === true)
	const kids = all.filter((s) => s.parent === mainId)
	const width = w ?? main.w
	const { variant: _variant, componentSet: _set, ...look } = main
	return [
		{ ...look, id, kind: "instance", name: set?.name ?? main.name, component: mainId, parent, x, y, w: width },
		...kids.map((k) => ({
			...k, id: copyId(id, mainId, k.id), parent: id, x: x + (k.x - main.x), y: y + (k.y - main.y),
			...(k.sizingW === "fill" && { w: width - (k.x - main.x) * 2 }),
			...(overrides[k.name] !== undefined && { text: overrides[k.name] }),
		})),
	]
}

/**
 * Makes a frame or group a main component, in place: same id, layers and position. Anything else
 * is wrapped in a new component first, named after it.
 */
export const toComponent = (scene: ReadonlyArray<Shape>, id: string, newId: string): { readonly changes: ReadonlyArray<CanvasChange>; readonly id: string } => {
	const index = indexScene(scene)
	const s = index.byId.get(id)
	if (s === undefined || s.kind === "component" || s.kind === "instance" || s.componentSet === true) return { changes: [], id }
	const parent = s.parent ?? null
	const siblings = (index.children.get(parent) ?? []).map((x) => x.id)
	const next = siblings[siblings.indexOf(id) + 1] ?? null
	if (s.kind === "frame" || s.kind === "group") {
		return {
			id,
			changes: [
				remove([id]),
				create([{ ...s, kind: "component", ...(s.kind === "group" && { fills: [] }) }, ...descendantsOf(index, id)]),
				reparent([id], parent, next),
			],
		}
	}
	return {
		id: newId,
		changes: [
			create([{ id: newId, kind: "component", name: s.name, parent, x: s.x, y: s.y, w: s.w, h: s.h, fills: [] }]),
			reparent([newId], parent, next),
			reparent([id], newId, null),
		],
	}
}

// --- overrides ------------------------------------------------------------------------------------
// An instance follows its main field by field. A field an instance's layer has changed from its main
// is an override: it stays when the main changes, until reset. Nothing is stored for it; a field is
// overridden when its value differs from the main's.

export const overrideFields = ["fills", "strokes", "strokeWidth", "radius", "opacity", "effects", "text", "font", "hidden"] as const
export const OverrideField = /* @__PURE__ */ Schema.Literals(overrideFields)
export type OverrideField = typeof OverrideField.Type

export const overrideNames: Record<OverrideField, string> = {
	fills: "Fill", strokes: "Stroke", strokeWidth: "Stroke weight", radius: "Corner radius", opacity: "Opacity", effects: "Effects", text: "Text", font: "Type", hidden: "Visibility",
}

const defaults: Partial<Record<OverrideField, unknown>> = { fills: [], strokes: [], effects: [], strokeWidth: 1, radius: 0, opacity: 1, hidden: false }
const valueOf = (s: Shape, field: OverrideField): unknown => s[field] ?? defaults[field] ?? null
// paint and effect ids differ between copies: compare what they look like
const looks = (v: unknown) => JSON.stringify(v, (k, x: unknown) => (k === "id" ? undefined : x))
const same = (a: Shape, b: Shape, field: OverrideField) => looks(valueOf(a, field)) === looks(valueOf(b, field))

/** The main layer an instance's layer copies: the main itself for the instance, its matching child for a layer in it. */
export const sourceOf = (all: ReadonlyArray<Shape>, layer: Shape): Shape | undefined => {
	if (layer.kind === "instance") return layer.component === undefined ? undefined : all.find((s) => s.id === layer.component)
	const instance = all.find((s) => s.id === layer.parent && s.kind === "instance")
	if (instance?.component === undefined) return undefined
	const rest = layer.id.slice(instance.id.length + 1)
	return all.find((s) => s.parent === instance.component && keyOf(instance.component!, s.id) === rest)
}

/** The fields an instance's layer has changed from its main. */
export const overridesOf = (all: ReadonlyArray<Shape>, layer: Shape): ReadonlyArray<OverrideField> => {
	const main = sourceOf(all, layer)
	return main === undefined ? [] : overrideFields.filter((f) => !same(layer, main, f))
}

const take = (from: Shape, field: OverrideField, id: string): ShapePatch => {
	const v = from[field]
	// copied paints and effects get ids of their own in the layer
	const own = (xs: ReadonlyArray<{ readonly id: string }> | undefined) => (xs ?? []).map((x, i) => ({ ...x, id: `${id}-${field[0]}${i}` }))
	return { [field]: field === "fills" || field === "strokes" || field === "effects" ? own(v as ReadonlyArray<{ readonly id: string }> | undefined) : v ?? defaults[field] } as unknown as ShapePatch
}

/** Puts a field of an instance's layers back to its main's. */
export const resetOverride = (all: ReadonlyArray<Shape>, layers: ReadonlyArray<Shape>, field: OverrideField): ReadonlyArray<CanvasChange> => {
	const patches = layers.flatMap((layer) => {
		const main = sourceOf(all, layer)
		return main === undefined || same(layer, main, field) ? [] : [{ id: layer.id, patch: take(main, field, layer.id) }]
	})
	return patches.length === 0 ? [] : [patch(patches)]
}

/**
 * What the instances in `target` take from an edit to their mains, `before` to `after`: each field
 * a main's layer changed, on every copy that still matched the old value. Overrides stay.
 */
export const followMains = (before: ReadonlyArray<Shape>, after: ReadonlyArray<Shape>, target: ReadonlyArray<Shape>): ReadonlyArray<CanvasChange> => {
	const was = new Map(before.map((s) => [s.id, s]))
	const mains = new Set(after.filter((s) => s.kind === "component").map((s) => s.id))
	const changed = after.filter((s) => {
		const old = was.get(s.id)
		if (old === undefined || old === s) return false
		const inMain = s.kind === "component" || mains.has(s.parent ?? "")
		return inMain && overrideFields.some((f) => !same(old, s, f))
	})
	const structure = followStructure(before, after, target)
	if (changed.length === 0) return structure
	const instances = new Set(target.filter((s) => s.kind === "instance").map((s) => s.id))
	const patches = target.flatMap((layer) => {
		if (!instances.has(layer.id) && !instances.has(layer.parent ?? "")) return []
		const now = sourceOf(after, layer)
		const old = now === undefined ? undefined : was.get(now.id)
		if (now === undefined || old === undefined || !changed.includes(now)) return []
		const fields = overrideFields.filter((f) => !same(old, now, f) && same(layer, old, f))
		return fields.length === 0 ? [] : [{ id: layer.id, patch: Object.assign({}, ...fields.map((f) => take(now, f, layer.id))) as ShapePatch }]
	})
	return patches.length === 0 ? structure : [patch(patches), ...structure]
}

/**
 * What the instances in `target` take from layers added to or removed from their mains, `before` to
 * `after`: a copy of each new layer, placed and stacked as in the main, and each removed layer's
 * copy gone. A layer moved into or out of a main counts as added or removed.
 */
export const followStructure = (before: ReadonlyArray<Shape>, after: ReadonlyArray<Shape>, target: ReadonlyArray<Shape>): ReadonlyArray<CanvasChange> => {
	const was = new Map(before.map((s) => [s.id, s.parent ?? null]))
	const now = indexScene(after)
	const here = new Set(target.map((s) => s.id))
	const gone: Array<string> = []
	const made: Array<Shape> = []
	const stacked: Array<CanvasChange> = []
	for (const main of after) {
		if (main.kind !== "component") continue
		const kids = now.children.get(main.id) ?? []
		const added = kids.filter((k) => was.get(k.id) !== main.id)
		const removed = before.filter((k) => k.parent === main.id && now.byId.get(k.id)?.parent !== main.id)
		if (added.length === 0 && removed.length === 0) continue
		for (const instance of target) {
			if (instance.kind !== "instance" || instance.component !== main.id) continue
			gone.push(...removed.map((k) => copyId(instance.id, main.id, k.id)).filter((id) => here.has(id)))
			for (const k of added) {
				const id = copyId(instance.id, main.id, k.id)
				if (here.has(id)) continue
				made.push({ ...k, id, parent: instance.id, x: instance.x + (k.x - main.x), y: instance.y + (k.y - main.y) })
				// under the copy of the layer above it in the main; on top when it's the main's top layer
				const above = kids[kids.indexOf(k) + 1]
				const next = above === undefined ? null : copyId(instance.id, main.id, above.id)
				if (next !== null && (here.has(next) || made.some((x) => x.id === next))) stacked.push(reparent([id], instance.id, next))
			}
		}
	}
	return [...(gone.length === 0 ? [] : [remove(gone)]), ...(made.length === 0 ? [] : [create(made)]), ...stacked]
}
