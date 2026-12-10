import type { Item, Value } from "./Record.ts"

// Dependencies between records: a relation field ("Blocked by") lists the records that must end
// before each one starts. A timeline draws them as lines; moving a record's end drags what it
// blocks along by the same days; a line whose record starts before its blocker ends is broken.
// Pure, so every host and the app's own writes share it.

/** `from` blocks `to`: `to` starts once `from` ends. Both are record ids. */
export interface Dependency {
	readonly from: string
	readonly to: string
}

/** The date fields a record runs between. */
export interface Span {
	readonly start: string
	readonly end: string
}

const DAY = 86_400_000
const dayOf = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY)
const isDate = (value: Value | undefined): value is string =>
	typeof value === "string" && !Number.isNaN(Date.parse(`${value.slice(0, 10)}T00:00:00Z`))
/** `iso` moved by `days`, keeping its time of day when it has one. */
const shifted = (iso: string, days: number) => {
	const date = new Date((dayOf(iso) + days) * DAY).toISOString().slice(0, 10)
	return iso.length > 10 ? `${date}${iso.slice(10)}` : date
}

/** The lines: each record's `key` lists the records blocking it. Ids that aren't among `items` are left out. */
export const dependenciesOf = (items: ReadonlyArray<Pick<Item, "id" | "values">>, key: string): ReadonlyArray<Dependency> => {
	const ids = new Set(items.map((i) => i.id))
	return items.flatMap((item) => {
		const blockers = item.values[key]
		const list = Array.isArray(blockers) ? blockers : typeof blockers === "string" ? [blockers] : []
		return [...new Set(list)].filter((b) => ids.has(b) && b !== item.id).map((from) => ({ from, to: item.id }))
	})
}

/** Every record downstream of `id`: what it blocks, and what those block, nearest first, each once. */
export const dependentsOf = (dependencies: ReadonlyArray<Dependency>, id: string): ReadonlyArray<string> => {
	const seen = new Set([id])
	const out: Array<string> = []
	for (let at = 0, queue = [id]; at < queue.length; at++) {
		for (const d of dependencies) {
			if (d.from !== queue[at] || seen.has(d.to)) continue
			seen.add(d.to)
			out.push(d.to)
			queue.push(d.to)
		}
	}
	return out
}

/** Whether `from` blocking `to` would close a loop: `to` already blocks `from`, or they're one record. */
export const closesLoop = (dependencies: ReadonlyArray<Dependency>, from: string, to: string): boolean =>
	from === to || dependentsOf(dependencies, to).includes(from)

/** One date to write: `item`'s `key` becomes `value`. */
export interface DateEdit {
	readonly item: string
	readonly key: string
	readonly value: string
}

/**
 * What moving `id`'s end by `days` drags along: every record downstream moves start and end by the
 * same days, so the gaps between them stay. Records without a date stay put.
 */
export const shiftDependents = (
	items: ReadonlyArray<Pick<Item, "id" | "values">>,
	dependencies: ReadonlyArray<Dependency>,
	id: string,
	days: number,
	span: Span,
): ReadonlyArray<DateEdit> => {
	if (days === 0 || !Number.isFinite(days)) return []
	const byId = new Map(items.map((i) => [i.id, i]))
	return dependentsOf(dependencies, id).flatMap((to) => {
		const row = byId.get(to)
		if (row === undefined) return []
		return [...new Set([span.start, span.end])].flatMap((key) => {
			const value = row.values[key]
			return isDate(value) ? [{ item: to, key, value: shifted(value, days) }] : []
		})
	})
}

/** Whole days from `from` to `to`, both ISO dates or date-times; null when either isn't a date. */
export const daysBetween = (from: Value | undefined, to: Value | undefined): number | null =>
	isDate(from) && isDate(to) ? dayOf(to) - dayOf(from) : null

/** A broken line: `to` starts `days` days before `from` ends (0: the same day). */
export interface Violation extends Dependency {
	readonly days: number
}

/** The lines that are broken: the blocked record starts on or before the day its blocker ends. */
export const violationsOf = (
	items: ReadonlyArray<Pick<Item, "id" | "values">>,
	dependencies: ReadonlyArray<Dependency>,
	span: Span,
): ReadonlyArray<Violation> => {
	const byId = new Map(items.map((i) => [i.id, i]))
	return dependencies.flatMap(({ from, to }) => {
		const a = byId.get(from)
		const b = byId.get(to)
		if (a === undefined || b === undefined) return []
		const gap = daysBetween(b.values[span.start] ?? b.values[span.end], a.values[span.end] ?? a.values[span.start])
		return gap !== null && gap >= 0 ? [{ from, to, days: gap }] : []
	})
}

/** Where a record lands once its blockers' late finishes push it: its start, its end, and by how many days. */
export interface Landing {
	/** its own start, or the day after its latest blocker lands */
	readonly start: string
	readonly end: string
	/** days past its own end it finishes; 0 on schedule */
	readonly slip: number
	/** the blockers that land on or after its own start */
	readonly late: ReadonlyArray<string>
}

/**
 * Where every dated record lands: a record starts the day after its last blocker ends (as that
 * blocker lands, so a late finish carries down the chain) and keeps its length. A loop is cut where
 * it closes; records without both dates are left out.
 */
export const forecastOf = (
	items: ReadonlyArray<Pick<Item, "id" | "values">>,
	dependencies: ReadonlyArray<Dependency>,
	span: Span,
): ReadonlyMap<string, Landing> => {
	const byId = new Map(items.map((i) => [i.id, i]))
	const done = new Map<string, Landing>()
	const visiting = new Set<string>()
	const land = (id: string): Landing | undefined => {
		const known = done.get(id)
		if (known !== undefined) return known
		const row = byId.get(id)
		const own = row?.values[span.start]
		const end = row?.values[span.end]
		if (!isDate(own) || !isDate(end) || visiting.has(id)) return undefined
		visiting.add(id)
		let start = own.slice(0, 10)
		const late: Array<string> = []
		for (const d of dependencies) {
			if (d.to !== id) continue
			const blocker = land(d.from)
			if (blocker === undefined) continue
			const free = shifted(blocker.end.slice(0, 10), 1)
			if (free > own.slice(0, 10)) late.push(d.from)
			if (free > start) start = free
		}
		visiting.delete(id)
		const slip = Math.max(0, dayOf(start) - dayOf(own))
		const result: Landing = { start, end: shifted(end.slice(0, 10), slip), slip, late }
		done.set(id, result)
		return result
	}
	for (const item of items) land(item.id)
	return done
}
