import { Schema } from "effect"
import { OptionTone } from "./OptionTone.ts"
import type { PropertyOption } from "./Record.ts"

// Labels as data a team edits: each label has a name and a color, and may sit in a group. A group
// marked single-select lets a record carry only one of its labels ("Type": Bug, Feature, Chore), so
// picking one takes its sibling off. Removing a group sets its labels free; removing a label takes it
// off every record. The rules are here; an app keeps the labels and runs `changeLabels`.

export const Label = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	tone: OptionTone,
	/** the group it sits in, or null */
	group: Schema.NullOr(Schema.String),
})
export type Label = typeof Label.Type

export const LabelGroup = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** a record carries at most one of its labels */
	exclusive: Schema.Boolean,
})
export type LabelGroup = typeof LabelGroup.Type

export const LabelSet = /* @__PURE__ */ Schema.Struct({ labels: Schema.Array(Label), groups: Schema.Array(LabelGroup) })
export type LabelSet = typeof LabelSet.Type

export const LabelChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Add", { name: Schema.String, tone: OptionTone, group: Schema.NullOr(Schema.String) }),
	Schema.TaggedStruct("Rename", { label: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("Recolor", { label: Schema.String, tone: OptionTone }),
	/** into a group, or out of every group (null) */
	Schema.TaggedStruct("Move", { label: Schema.String, group: Schema.NullOr(Schema.String) }),
	Schema.TaggedStruct("Remove", { label: Schema.String }),
	Schema.TaggedStruct("AddGroup", { name: Schema.String, exclusive: Schema.Boolean }),
	Schema.TaggedStruct("RenameGroup", { group: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("RemoveGroup", { group: Schema.String }),
])
export type LabelChange = typeof LabelChange.Type

/** The tones a label can take, in the order a new one is given them. */
export const labelTones: ReadonlyArray<OptionTone> = OptionTone.literals

const nameProblem = (taken: ReadonlyArray<{ readonly id: string; readonly name: string }>, name: string, self: string | null, noun: string) => {
	const trimmed = name.trim()
	if (trimmed === "") return `Name the ${noun}.`
	if (trimmed.length > 40) return "Keep the name under 40 characters."
	const twin = taken.find((x) => x.id !== self && x.name.trim().toLowerCase() === trimmed.toLowerCase())
	return twin === undefined ? null : `There's already a ${noun} called ${twin.name}.`
}

/** The labels after `change`, or why it can't be. `id` names a new label or group. */
export const changeLabels = (set: LabelSet, change: LabelChange, id: string): { readonly set: LabelSet } | { readonly problem: string } => {
	const target = "label" in change ? change.label : null
	const label = set.labels.find((l) => l.id === target)
	const group = "group" in change && change.group !== null ? set.groups.find((g) => g.id === change.group) : undefined
	const goneLabel = { problem: "That label no longer exists." }
	const goneGroup = { problem: "That group no longer exists." }
	const labels = (f: (l: Label) => Label) => ({ set: { ...set, labels: set.labels.map((l) => (l.id === target ? f(l) : l)) } })
	switch (change._tag) {
		case "Add": {
			if (change.group !== null && group === undefined) return goneGroup
			const problem = nameProblem(set.labels, change.name, null, "label")
			return problem !== null ? { problem } : { set: { ...set, labels: [...set.labels, { id, name: change.name.trim(), tone: change.tone, group: change.group }] } }
		}
		case "Rename": {
			if (label === undefined) return goneLabel
			const problem = nameProblem(set.labels, change.name, change.label, "label")
			return problem !== null ? { problem } : labels((l) => ({ ...l, name: change.name.trim() }))
		}
		case "Recolor":
			return label === undefined ? goneLabel : labels((l) => ({ ...l, tone: change.tone }))
		case "Move":
			if (label === undefined) return goneLabel
			if (change.group !== null && group === undefined) return goneGroup
			return labels((l) => ({ ...l, group: change.group }))
		case "Remove":
			return label === undefined ? goneLabel : { set: { ...set, labels: set.labels.filter((l) => l.id !== change.label) } }
		case "AddGroup": {
			const problem = nameProblem(set.groups, change.name, null, "group")
			return problem !== null ? { problem } : { set: { ...set, groups: [...set.groups, { id, name: change.name.trim(), exclusive: change.exclusive }] } }
		}
		case "RenameGroup": {
			if (group === undefined) return goneGroup
			const problem = nameProblem(set.groups, change.name, change.group, "group")
			return problem !== null ? { problem } : { set: { ...set, groups: set.groups.map((g) => (g.id === change.group ? { ...g, name: change.name.trim() } : g)) } }
		}
		case "RemoveGroup":
			// its labels stay, out of any group
			return group === undefined ? goneGroup : {
				set: { groups: set.groups.filter((g) => g.id !== change.group), labels: set.labels.map((l) => (l.group === change.group ? { ...l, group: null } : l)) },
			}
	}
}

/**
 * A record's labels after an edit, kept to the rules: labels that no longer exist drop out, and in a
 * single-select group only one stays. The one `before` didn't have wins; otherwise the first held does.
 */
export const keepLabels = (set: LabelSet, before: ReadonlyArray<string>, after: ReadonlyArray<string>): ReadonlyArray<string> => {
	const known = after.filter((id) => set.labels.some((l) => l.id === id))
	const exclusive = new Set(set.groups.filter((g) => g.exclusive).map((g) => g.id))
	const groupOf = (id: string) => set.labels.find((l) => l.id === id)?.group ?? null
	const chosen = new Map<string, string>()
	for (const id of known) {
		const g = groupOf(id)
		if (g === null || !exclusive.has(g)) continue
		const held = chosen.get(g)
		if (held === undefined || (before.includes(held) && !before.includes(id))) chosen.set(g, id)
	}
	return known.filter((id) => {
		const g = groupOf(id)
		return g === null || !exclusive.has(g) || chosen.get(g) === id
	})
}

/** The labels as a field's choices, grouped labels after the free ones. */
export const labelChoices = (set: LabelSet): ReadonlyArray<PropertyOption> =>
	labelSections(set).flatMap((section) => section.labels.map((l) => ({ value: l.id, label: l.name, tone: l.tone })))

/** The groups in order, each with its labels; the free labels first, under a null group. */
export const labelSections = (set: LabelSet): ReadonlyArray<{ readonly group: LabelGroup | null; readonly labels: ReadonlyArray<Label> }> => [
	{ group: null, labels: set.labels.filter((l) => l.group === null || !set.groups.some((g) => g.id === l.group)) },
	...set.groups.map((g) => ({ group: g, labels: set.labels.filter((l) => l.group === g.id) })),
]
