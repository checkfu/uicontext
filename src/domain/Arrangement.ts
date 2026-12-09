import { Schema } from "effect"

// How one person arranges a shared list for themselves, with no host: what they pinned to the top (in
// their order), the sections they made and what they filed in each, and a status they chose for an item
// in place of the one the app works out. Nobody else sees it: each person keeps their own. Every change
// is a pure step that either gives the new arrangement or says, in a sentence, why not.

export const ArrangementSection = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String })
export type ArrangementSection = typeof ArrangementSection.Type

export const Arrangement = /* @__PURE__ */ Schema.Struct({
	/** in the order they show */
	sections: Schema.Array(ArrangementSection),
	/** item ids, top first */
	pinned: Schema.Array(Schema.String),
	/** item id → section id */
	filed: Schema.Record(Schema.String, Schema.String),
	/** item id → the status the person chose; left out, the app's own shows */
	chosen: Schema.Record(Schema.String, Schema.String),
})
export type Arrangement = typeof Arrangement.Type

export const emptyArrangement: Arrangement = { sections: [], pinned: [], filed: {}, chosen: {} }

export const ArrangementChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Pin", { ids: Schema.Array(Schema.String), pinned: Schema.Boolean }),
	Schema.TaggedStruct("MovePin", { id: Schema.String, direction: Schema.Literals(["up", "down"]) }),
	/** null takes the items out of any section */
	Schema.TaggedStruct("File", { ids: Schema.Array(Schema.String), section: Schema.NullOr(Schema.String) }),
	/** "" goes back to the app's own status */
	Schema.TaggedStruct("Choose", { ids: Schema.Array(Schema.String), status: Schema.String }),
	Schema.TaggedStruct("CreateSection", { id: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("RenameSection", { section: Schema.String, name: Schema.String }),
	/** what was filed in it goes back to where it came from */
	Schema.TaggedStruct("RemoveSection", { section: Schema.String }),
])
export type ArrangementChange = typeof ArrangementChange.Type

export type Arranged = { readonly _tag: "Arranged"; readonly arrangement: Arrangement } | { readonly _tag: "Refused"; readonly reason: string }

const ok = (arrangement: Arrangement): Arranged => ({ _tag: "Arranged", arrangement })
const no = (reason: string): Arranged => ({ _tag: "Refused", reason })
const without = <V>(record: Readonly<Record<string, V>>, ids: ReadonlyArray<string>) =>
	Object.fromEntries(Object.entries(record).filter(([id]) => !ids.includes(id)))

/** A section's name as kept: trimmed, at most 40 characters. */
export const sectionName = (name: string) => name.trim().slice(0, 40)

/**
 * One change to a person's arrangement. `statuses` are the ones a person may choose. Pinning moves
 * an item to the end of the pinned ones; filing or pinning an item that's gone is the app's to refuse.
 */
export const arrange = (a: Arrangement, change: ArrangementChange, statuses: ReadonlyArray<string>): Arranged => {
	switch (change._tag) {
		case "Pin":
			return ok({ ...a, pinned: change.pinned ? [...a.pinned.filter((id) => !change.ids.includes(id)), ...change.ids] : a.pinned.filter((id) => !change.ids.includes(id)) })
		case "MovePin": {
			const at = a.pinned.indexOf(change.id)
			if (at < 0) return no("It isn't pinned.")
			const to = change.direction === "up" ? at - 1 : at + 1
			if (to < 0 || to >= a.pinned.length) return ok(a)
			const pinned = [...a.pinned]
			pinned[at] = pinned[to]!
			pinned[to] = change.id
			return ok({ ...a, pinned })
		}
		case "File": {
			if (change.section !== null && !a.sections.some((s) => s.id === change.section)) return no("That section is gone.")
			const section = change.section
			return ok({ ...a, filed: section === null ? without(a.filed, change.ids) : { ...a.filed, ...Object.fromEntries(change.ids.map((id) => [id, section])) } })
		}
		case "Choose":
			if (change.status !== "" && !statuses.includes(change.status)) return no("That status isn't one you can choose.")
			return ok({ ...a, chosen: change.status === "" ? without(a.chosen, change.ids) : { ...a.chosen, ...Object.fromEntries(change.ids.map((id) => [id, change.status])) } })
		case "CreateSection": {
			const name = sectionName(change.name)
			if (name === "") return no("Name the section first.")
			if (a.sections.some((s) => s.name.toLowerCase() === name.toLowerCase())) return no(`You already have a section called “${name}”.`)
			return ok({ ...a, sections: [...a.sections, { id: change.id, name }] })
		}
		case "RenameSection": {
			const name = sectionName(change.name)
			if (!a.sections.some((s) => s.id === change.section)) return no("That section is gone.")
			if (name === "") return no("Name the section first.")
			if (a.sections.some((s) => s.id !== change.section && s.name.toLowerCase() === name.toLowerCase())) return no(`You already have a section called “${name}”.`)
			return ok({ ...a, sections: a.sections.map((s) => (s.id === change.section ? { ...s, name } : s)) })
		}
		case "RemoveSection":
			if (!a.sections.some((s) => s.id === change.section)) return no("That section is gone.")
			return ok({ ...a, sections: a.sections.filter((s) => s.id !== change.section), filed: Object.fromEntries(Object.entries(a.filed).filter(([, s]) => s !== change.section)) })
	}
}

/**
 * A list laid out by an arrangement: the pinned items first, in the person's order; then each section
 * with what's filed there; then the rest, for the app to group as it does. An item shows once.
 */
export const arranged = <T extends { readonly id: string }>(items: ReadonlyArray<T>, a: Arrangement) => {
	const byId = new Map(items.map((x) => [x.id, x] as const))
	const pinned = a.pinned.flatMap((id) => byId.get(id) ?? [])
	const pinnedIds = new Set(pinned.map((x) => x.id))
	const filedIn = (x: T) => (a.sections.some((s) => s.id === a.filed[x.id]) ? a.filed[x.id]! : null)
	return {
		pinned,
		sections: a.sections.map((section) => ({ section, items: items.filter((x) => !pinnedIds.has(x.id) && filedIn(x) === section.id) })),
		rest: items.filter((x) => !pinnedIds.has(x.id) && filedIn(x) === null),
	}
}
