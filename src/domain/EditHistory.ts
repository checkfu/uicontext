import { Schema } from "effect"
import { type Item, type Property, Value } from "./Record.ts"
import { formatValue, readValue, sameValue, TITLE } from "./RecordQuery.ts"

// Undo for edits to records, with no host. An app gathers the edits one gesture asks for (a drop that
// sets a status and a priority, a shortcut applied to five selected rows) into one change, reads each
// value before it lands, and keeps the changes newest last. Undo asks for the old values back; redo
// asks for the new ones again.
//
//   const change = changeOf(edits, records)        // when the edits are asked for
//   history = pushChange(history, change)
//   const { edits, history } = undoChange(history)  // Mod+Z, or the toast's Undo
//   const { edits, kept } = putBack(change, records) // later: what nobody edited since

/** One value a person changed: what it was, and what they asked for. */
export const ValueChange = /* @__PURE__ */ Schema.Struct({ item: Schema.String, key: Schema.String, before: Value, after: Value })
export type ValueChange = typeof ValueChange.Type

/** The changes from one gesture. */
export const Change = /* @__PURE__ */ Schema.Array(ValueChange)
export type Change = typeof Change.Type

/** What can be undone, newest last, and what was undone and can be redone, newest last. */
export const EditHistory = /* @__PURE__ */ Schema.Struct({ done: Schema.Array(Change), undone: Schema.Array(Change) })
export type EditHistory = typeof EditHistory.Type

export const emptyHistory: EditHistory = { done: [], undone: [] }

/** How many changes undo reaches back. */
const DEPTH = 30

/** The changes `edits` make, read from `records` before they land; no-ops and unknown records are left out. */
export const changeOf = (
	edits: ReadonlyArray<{ readonly item: string; readonly key: string; readonly value: Value }>,
	records: ReadonlyArray<Item>,
): Change =>
	edits.flatMap((edit) => {
		const record = records.find((r) => r.id === edit.item)
		if (record === undefined) return []
		const before = readValue(record, edit.key)
		return sameValue(before, edit.value) ? [] : [{ item: edit.item, key: edit.key, before, after: edit.value }]
	})

/** Adds a change; a new change clears what could be redone. */
export const pushChange = (history: EditHistory, change: Change): EditHistory =>
	change.length === 0 ? history : { done: [...history.done, change].slice(-DEPTH), undone: [] }

const toEdits = (change: Change, back: boolean) =>
	change.map((c) => ({ item: c.item, key: c.key, value: back ? c.before : c.after }))

/** The edits that put the newest change back, and the history after; nothing when there's none. */
export const undoChange = (history: EditHistory) => {
	const last = history.done.at(-1)
	if (last === undefined) return { edits: [], change: [] as Change, history }
	return { edits: toEdits(last, true), change: last, history: { done: history.done.slice(0, -1), undone: [...history.undone, last] } }
}

/** The edits that apply the newest undone change again, and the history after. */
export const redoChange = (history: EditHistory) => {
	const last = history.undone.at(-1)
	if (last === undefined) return { edits: [], change: [] as Change, history }
	return { edits: toEdits(last, false), change: last, history: { done: [...history.done, last], undone: history.undone.slice(0, -1) } }
}

/**
 * The edits that put a change back, long after it was made (an assistant's run, say), and the values
 * left alone because someone edited them since: a put-back never undoes a newer edit.
 */
export const putBack = (change: Change, records: ReadonlyArray<Item>): { readonly edits: ReadonlyArray<{ readonly item: string; readonly key: string; readonly value: Value }>; readonly kept: Change } => {
	const still = (c: ValueChange) => {
		const record = records.find((r) => r.id === c.item)
		return record !== undefined && sameValue(readValue(record, c.key), c.after)
	}
	return { edits: toEdits(change.filter(still), true), kept: change.filter((c) => !still(c)) }
}

/**
 * Says what a change did, for a toast: "WEB-11: Status In Progress, Priority Urgent" for one record,
 * "3 issues: Status Done" for several. `noun` names several records.
 */
export const describeChange = (
	change: Change,
	fields: ReadonlyArray<Property>,
	records: ReadonlyArray<Item>,
	noun: { readonly one: string; readonly other: string } = { one: "record", other: "records" },
	locale?: string,
): string => {
	const items = [...new Set(change.map((c) => c.item))]
	const keys = [...new Set(change.map((c) => c.key))]
	const valueOf = (key: string) => {
		const field = fields.find((f) => f.key === key)
		const after = change.find((c) => c.key === key)!.after
		if (key === TITLE) return `Title ${String(after ?? "")}`
		if (field === undefined) return key
		const empty = after === null || after === "" || (Array.isArray(after) && after.length === 0)
		return empty ? `${field.label} cleared` : `${field.label} ${formatValue(field, after, locale)}`
	}
	const record = records.find((r) => r.id === items[0])
	const who = items.length === 1 ? (record?.prefix ?? record?.title ?? noun.one) : `${items.length} ${noun.other}`
	return `${who}: ${keys.map(valueOf).join(", ")}`
}
