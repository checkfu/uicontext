import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { MenuEntry } from "../../Menu.core.ts"
import type { Item } from "../../domain/Record.ts"
import { changeLabels, type Label, type LabelChange, type LabelGroup, type LabelSet, labelTones } from "../../domain/Labels.ts"
import { OptionTone } from "../../domain/OptionTone.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { emptyWorkspace } from "./domain/Workspace.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { ListIssues } from "./queries/ListIssues.ts"
import { ChangeLabels } from "./writes.ts"

// The workspace's labels, for the browser's Settings page and the phone's Settings screen: a section
// per group (the free labels first), a row per label with its color, how many issues carry it and its
// menu (rename, color, move to a group, remove); groups rename and remove from their own menu, and a
// new group says whether it is single-select. The rules are the kit's (`changeLabels`); the hosts draw.

const Editing = Schema.Struct({
	kind: Schema.Literals(["label", "group"]),
	/** null for a new one */
	id: Schema.NullOr(Schema.String),
	/** a new label's group */
	group: Schema.NullOr(Schema.String),
	name: Schema.String,
	/** a new group: one label per issue */
	exclusive: Schema.Boolean,
})

export const LabelsMessage = UiSchema.TaggedEnum({
	PressedAddLabel: { group: Schema.NullOr(Schema.String) },
	PressedAddGroup: {},
	/** a label's menu: rename or remove */
	PickedLabelAction: { label: Schema.String, action: Schema.String },
	/** a label's menu radios: its color, or its group ("none" for no group) */
	PickedLabelRadio: { label: Schema.String, group: Schema.String, value: Schema.String },
	/** a group's menu: rename or remove */
	PickedGroupAction: { group: Schema.String, action: Schema.String },
	EditedName: { name: Schema.String },
	ToggledExclusive: { on: Schema.Boolean },
	PressedSave: {},
	PressedCancel: {},
	PressedConfirmRemove: {},
	Settled: {},
	Refused: { reason: Schema.String },
})
export type LabelsMessage = typeof LabelsMessage.Type

const LabelsModel = Schema.Struct({
	editing: Schema.NullOr(Editing),
	/** the label or group being removed */
	removing: Schema.NullOr(Schema.Struct({ kind: Schema.Literals(["label", "group"]), id: Schema.String })),
	busy: Schema.Boolean,
	/** why the last change didn't happen */
	problem: Schema.NullOr(Schema.String),
})
export type LabelsModel = typeof LabelsModel.Type

const LabelsDefinition = Component.define({
	name: "TrackerLabels",
	props: Schema.Struct({}),
	model: LabelsModel,
	message: LabelsMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: {
		workspace: { query: GetWorkspace, args: () => ({}) },
		issues: { query: ListIssues, args: () => ({}) },
	},
})

const ask = (change: LabelChange) =>
	ChangeLabels.make({ change }).pipe(Command.match({ onSuccess: () => LabelsMessage.Settled(), onFailure: ({ reason }) => LabelsMessage.Refused({ reason }) }))

/** The editor with no view; the browser and the phone finish it with their own. */
export const LabelsLogic = LabelsDefinition.logic({
	init: () => ({ editing: null, removing: null, busy: false, problem: null }),
	update: ($, message) => {
		const set = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).labels
		// checked here first, so a slip shows at once; the service checks again
		const send = (change: LabelChange, next: Partial<LabelsModel> = {}) => {
			const checked = changeLabels(set, change, "new")
			return "problem" in checked ? $.evolve({ problem: checked.problem }) : $.evolve({ ...next, busy: true, problem: null }).run(ask(change))
		}
		switch (message._tag) {
			case "PressedAddLabel": return $.evolve({ editing: { kind: "label", id: null, group: message.group, name: "", exclusive: false }, removing: null, problem: null })
			case "PressedAddGroup": return $.evolve({ editing: { kind: "group", id: null, group: null, name: "", exclusive: false }, removing: null, problem: null })
			case "PickedLabelAction": {
				const label = set.labels.find((l) => l.id === message.label)
				if (label === undefined) return $.model
				return message.action === "rename"
					? $.evolve({ editing: { kind: "label", id: label.id, group: label.group, name: label.name, exclusive: false }, removing: null, problem: null })
					: message.action === "remove" ? $.evolve({ removing: { kind: "label", id: label.id }, problem: null }) : $.model
			}
			case "PickedLabelRadio":
				if (message.group === "color" && Schema.is(OptionTone)(message.value)) return send({ _tag: "Recolor", label: message.label, tone: message.value })
				if (message.group === "group") return send({ _tag: "Move", label: message.label, group: message.value === "none" ? null : message.value })
				return $.model
			case "PickedGroupAction": {
				const group = set.groups.find((g) => g.id === message.group)
				if (group === undefined) return $.model
				return message.action === "rename"
					? $.evolve({ editing: { kind: "group", id: group.id, group: null, name: group.name, exclusive: group.exclusive }, removing: null, problem: null })
					: message.action === "remove" ? $.evolve({ removing: { kind: "group", id: group.id }, problem: null }) : $.model
			}
			case "EditedName": return $.model.editing === null ? $.model : $.evolve({ editing: { ...$.model.editing, name: message.name }, problem: null })
			case "ToggledExclusive": return $.model.editing === null ? $.model : $.evolve({ editing: { ...$.model.editing, exclusive: message.on } })
			case "PressedCancel": return $.evolve({ editing: null, removing: null, problem: null })
			case "PressedSave": {
				const e = $.model.editing
				if (e === null || $.model.busy) return $.model
				if (e.kind === "label") {
					if (e.id !== null && set.labels.find((l) => l.id === e.id)?.name === e.name.trim()) return $.evolve({ editing: null })
					return send(e.id === null
						? { _tag: "Add", name: e.name, group: e.group, tone: labelTones[set.labels.length % labelTones.length]! }
						: { _tag: "Rename", label: e.id, name: e.name }, { editing: null })
				}
				if (e.id !== null && set.groups.find((g) => g.id === e.id)?.name === e.name.trim()) return $.evolve({ editing: null })
				return send(e.id === null ? { _tag: "AddGroup", name: e.name, exclusive: e.exclusive } : { _tag: "RenameGroup", group: e.id, name: e.name }, { editing: null })
			}
			case "PressedConfirmRemove": {
				const r = $.model.removing
				if (r === null || $.model.busy) return $.model
				return send(r.kind === "label" ? { _tag: "Remove", label: r.id } : { _tag: "RemoveGroup", group: r.id }, { removing: null })
			}
			case "Settled": return $.evolve({ busy: false })
			case "Refused": return $.evolve({ busy: false, problem: message.reason })
		}
	},
})

/** How many issues carry each label. */
export const labelCounts = (issues: ReadonlyArray<Item>): Readonly<Record<string, number>> => {
	const out: Record<string, number> = {}
	for (const issue of issues) {
		const labels = issue.values["labels"]
		if (Array.isArray(labels)) for (const l of labels) out[l] = (out[l] ?? 0) + 1
	}
	return out
}

export const toneNames: Readonly<Record<OptionTone, string>> = {
	gray: "Gray", red: "Red", orange: "Orange", yellow: "Yellow", green: "Green", blue: "Blue", indigo: "Indigo", purple: "Purple",
}

/** A label's menu: rename, its color, its group, and remove. */
export const labelMenu = (set: LabelSet, label: Label): ReadonlyArray<MenuEntry> => [
	{ _tag: "Item", value: "rename", label: "Rename" },
	{ _tag: "Submenu", value: "color", label: "Color", entries: [{ _tag: "Radio", group: "color", value: label.tone, options: labelTones.map((t) => ({ value: t, label: toneNames[t] })) }] },
	...(set.groups.length === 0 ? [] : [{
		_tag: "Submenu" as const, value: "group", label: "Group",
		entries: [{ _tag: "Radio" as const, group: "group", value: label.group ?? "none", options: [{ value: "none", label: "No group" }, ...set.groups.map((g) => ({ value: g.id, label: g.name }))] }],
	}]),
	{ _tag: "Separator" },
	{ _tag: "Item", value: "remove", label: "Remove…", tone: "danger" },
]

/** A group's menu: rename and remove. */
export const groupMenu: ReadonlyArray<MenuEntry> = [
	{ _tag: "Item", value: "rename", label: "Rename" },
	{ _tag: "Separator" },
	{ _tag: "Item", value: "remove", label: "Remove…", tone: "danger" },
]

/** "Bug" is on 3 issues; a group's labels stay, out of any group. */
export const removeCopy = (set: LabelSet, removing: { readonly kind: "label" | "group"; readonly id: string } | null, counts: Readonly<Record<string, number>>) => {
	if (removing === null) return { title: "", description: "" }
	if (removing.kind === "group") {
		const group: LabelGroup | undefined = set.groups.find((g) => g.id === removing.id)
		return { title: `Remove ${group?.name ?? "this group"}?`, description: "Its labels stay, out of any group." }
	}
	const label = set.labels.find((l) => l.id === removing.id)
	const n = counts[removing.id] ?? 0
	return { title: `Remove ${label?.name ?? "this label"}?`, description: n === 0 ? "No issues carry it." : `It comes off ${n === 1 ? "1 issue" : `${n} issues`}.` }
}
