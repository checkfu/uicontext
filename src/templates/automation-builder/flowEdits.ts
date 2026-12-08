import { ROOT } from "../../domain/Flow.ts"
import { allPaths, copySteps, editSequence, editStep, emptyConditions, emptyStep, findStep, flatten, type Path, placeOf, type Step, titleOf } from "./domain/Workflow.ts"

// What editing a workflow's flow does to its steps, for the browser's diagram and the phone's list
// alike: add a step or a path, move, copy, turn off or remove one. Each returns the new steps, and
// what it made when it made something; undefined when the edit doesn't apply.

const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"

/** An id no step or path uses yet: `step-3`, `path-4`. */
export const freshId = (steps: ReadonlyArray<Step>, prefix: string, from = 1) => {
	const used = new Set([...flatten(steps).map((s) => s.id), ...allPaths(steps).map((p) => p.id)])
	let n = from
	while (used.has(`${prefix}-${n}`)) n++
	return `${prefix}-${n}`
}

/** An empty step in a sequence (ROOT or a path's id) at `index`; the first at the top is the trigger. */
export const addStep = (steps: ReadonlyArray<Step>, path: string, index: number, id: string) => {
	const step = emptyStep(id, path === ROOT && index === 0 ? "trigger" : "action")
	return { step, steps: editSequence(steps, path, (seq) => [...seq.slice(0, index), step, ...seq.slice(index)]) }
}

/** Another path on a split, named by its letter; it goes before the fallback, which stays last. */
export const addPath = (steps: ReadonlyArray<Step>, owner: string, id: string) => {
	const found = findStep(steps, owner)
	if (found === undefined || found.kind !== "paths") return undefined
	const path: Path = { id, label: `Path ${letters[found.paths.length] ?? found.paths.length + 1}`, conditions: emptyConditions, steps: [] }
	const paths = found.paths.length >= 2 ? [...found.paths.slice(0, -1), path, found.paths.at(-1)!] : [...found.paths, path]
	return { path, steps: editStep(steps, owner, (s) => ({ ...s, paths })) }
}

/**
 * Where a step dragged within its sequence lands: the place among its siblings whose middles sit above
 * `at`, the dragged step's middle. The trigger stays first. Undefined when the step can't be dragged.
 */
export const dropPlace = (steps: ReadonlyArray<Step>, id: string, middleOf: (id: string) => number | undefined, at: number) => {
	const place = placeOf(steps, id)
	if (place === undefined || findStep(steps, id)?.kind === "trigger") return undefined
	const seq = place.path === ROOT ? steps : (allPaths(steps).find((p) => p.id === place.path)?.steps ?? [])
	const others = seq.filter((s) => s.id !== id)
	const above = others.filter((s) => (middleOf(s.id) ?? Infinity) < at).length
	const first = place.path === ROOT && seq[0]?.kind === "trigger" ? 1 : 0
	const to = Math.max(first, above)
	/** the sibling it lands before, or undefined at the end of the sequence */
	const before = others[to]?.id
	return { path: place.path, from: place.index, to, before }
}

/** A step moved within its sequence; the trigger stays first. */
export const moveStep = (steps: ReadonlyArray<Step>, path: string, from: number, to: number) =>
	editSequence(steps, path, (seq) => {
		const next = [...seq]
		next.splice(to, 0, ...next.splice(from, 1))
		return path === ROOT && seq[0]?.kind === "trigger" && next[0]?.kind !== "trigger" ? seq : next
	})

/** A step gone with its paths and their steps; the trigger can't go. Also every id that went. */
export const removeStep = (steps: ReadonlyArray<Step>, id: string) => {
	const place = placeOf(steps, id)
	const step = findStep(steps, id)
	if (place === undefined || step === undefined || step.kind === "trigger") return undefined
	const gone = new Set([id, ...flatten(step.paths.flatMap((p) => p.steps)).map((s) => s.id), ...allPaths([step]).map((p) => p.id)])
	return { gone, steps: editSequence(steps, place.path, (seq) => seq.filter((s) => s.id !== id)) }
}

/** A copy of a step, and of the paths under it, just after it; `make` names each copied id. */
export const duplicateStep = (steps: ReadonlyArray<Step>, id: string, make: (old: string) => string) => {
	const place = placeOf(steps, id)
	const original = findStep(steps, id)
	if (place === undefined || original === undefined || original.kind === "trigger") return undefined
	const copy = { ...copySteps([original], make)[0]!, title: `${titleOf(original)} (copy)` }
	return { copy, steps: editSequence(steps, place.path, (seq) => [...seq.slice(0, place.index + 1), copy, ...seq.slice(place.index + 1)]) }
}

/** A step turned off (runs pass it by) or on again. */
export const setDisabled = (steps: ReadonlyArray<Step>, id: string, disabled: boolean) => editStep(steps, id, (s) => ({ ...s, disabled }))
