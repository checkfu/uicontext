import type { Arrangement, ArrangementChange } from "../../../domain/Arrangement.ts"
<<<<<<< HEAD
import type { MenuEntry } from "../../../Menu.ts"
import { Schema } from "effect"
import { CHOSEN_STATUSES, chosenWord, chosenWords } from "../domain/Workspace.ts"
=======
import type { MenuEntry } from "../../../Menu.core.ts"
import { CHOSEN_STATUSES, chosenWords } from "../domain/Workspace.ts"
>>>>>>> a10a2fb22 (Main green: settings pages typecheck, diff fold events, sidebar width, first-load size budget)

// One workspace's place in this person's own sidebar, from its header's menu: pin it or take it off,
// move it among the pinned, file it in a section, choose its status or go back to the automatic one.
// Pure, so what each choice shows and asks is tested without a browser; the phone lists the same choices.

const NO_SECTION = "none"
const AUTOMATIC = "auto"

/** The menu's entries for one workspace. Values start "org:" so they sit beside a page's own. */
export const organizeEntries = (a: Arrangement, id: string): ReadonlyArray<MenuEntry> => {
	const at = a.pinned.indexOf(id)
	const pinned = at >= 0
	const section = a.filed[id]
	return [
		{ _tag: "Item", value: pinned ? "org:unpin" : "org:pin", label: pinned ? "Unpin" : "Pin to the top" },
		...(pinned && at > 0 ? [{ _tag: "Item", value: "org:up", label: "Move up in Pinned" } as const] : []),
		...(pinned && at < a.pinned.length - 1 ? [{ _tag: "Item", value: "org:down", label: "Move down in Pinned" } as const] : []),
		...(a.sections.length === 0 ? [] : [{
			_tag: "Submenu", value: "org:section", label: "Move to section",
			entries: [{ _tag: "Radio", group: "section", value: a.sections.some((s) => s.id === section) ? section! : NO_SECTION, options: [{ value: NO_SECTION, label: "No section" }, ...a.sections.map((s) => ({ value: s.id, label: s.name }))] }],
		} as const]),
		{
			_tag: "Submenu", value: "org:status", label: "Status",
			entries: [{ _tag: "Radio", group: "status", value: a.chosen[id] ?? AUTOMATIC, options: [{ value: AUTOMATIC, label: "Automatic", description: "From the agent and the pull request" }, ...CHOSEN_STATUSES.map((s) => ({ value: s, label: chosenWords[s] }))] }],
		},
	]
}

/** What a pick from those entries asks for, or null for one that isn't the menu's. */
export const organizeChange = (id: string, pick: { readonly value: string; readonly group?: string | undefined }): ArrangementChange | null => {
	if (pick.group === "section") return { _tag: "File", ids: [id], section: pick.value === NO_SECTION ? null : pick.value }
	if (pick.group === "status") return { _tag: "Choose", ids: [id], status: pick.value === AUTOMATIC ? "" : pick.value }
	switch (pick.value) {
		case "org:pin": return { _tag: "Pin", ids: [id], pinned: true }
		case "org:unpin": return { _tag: "Pin", ids: [id], pinned: false }
		case "org:up": return { _tag: "MovePin", id, direction: "up" }
		case "org:down": return { _tag: "MovePin", id, direction: "down" }
		default: return null
	}
}

/** The same choices as rows of a settings list, for the phone: a section (when there are any) and a status. */
export const organizeSettings = (a: Arrangement, id: string) => [
	...(a.sections.length === 0 ? [] : [{
		id: "section", label: "Section", description: "Where it sits in your list",
		value: a.sections.some((s) => s.id === a.filed[id]) ? a.filed[id]! : NO_SECTION,
		options: [{ value: NO_SECTION, label: "No section" }, ...a.sections.map((s) => ({ value: s.id, label: s.name }))],
	}]),
	{
		id: "status", label: "Status", description: "Automatic follows the agent and the pull request",
		value: a.chosen[id] ?? AUTOMATIC,
		options: [{ value: AUTOMATIC, label: "Automatic" }, ...CHOSEN_STATUSES.map((s) => ({ value: s, label: chosenWords[s] }))],
	},
]

// Organize: many workspaces at once. Tick some, then archive, mark read, pin or unpin, file them in a
// section or choose their status; and make, rename and remove sections. Each workspace goes through or is
// refused on its own: the refused are named with the runner's sentence, and the rest still change.

export const BulkAction = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Archive", {}),
	Schema.TaggedStruct("MarkRead", {}),
	Schema.TaggedStruct("Pin", { pinned: Schema.Boolean }),
	/** null takes them out of their sections */
	Schema.TaggedStruct("File", { section: Schema.NullOr(Schema.String) }),
	/** "" goes back to the automatic status */
	Schema.TaggedStruct("Choose", { status: Schema.String }),
])
export type BulkAction = typeof BulkAction.Type

export const BulkResult = /* @__PURE__ */ Schema.Struct({
	done: Schema.Array(Schema.String),
	refused: Schema.Array(Schema.Struct({ id: Schema.String, reason: Schema.String })),
})
export type BulkResult = typeof BulkResult.Type

const plural = (n: number) => `${n} ${n === 1 ? "workspace" : "workspaces"}`

/** What a bulk action did, past tense, before the count: "Archived 2 workspaces." */
export const bulkVerb = (action: BulkAction, sections: ReadonlyArray<{ readonly id: string; readonly name: string }>): string => {
	switch (action._tag) {
		case "Archive": return "Archived"
		case "MarkRead": return "Marked as read:"
		case "Pin": return action.pinned ? "Pinned" : "Unpinned"
		case "File": {
			const name = sections.find((s) => s.id === action.section)?.name
			return name === undefined ? "Took out of their sections:" : `Moved to “${name}”:`
		}
		case "Choose": return action.status === "" ? "Back to automatic status:" : `Set to ${chosenWord(action.status) ?? action.status}:`
	}
}

/** The sentence after a bulk action: how many went through, and each refused one by title with its reason. */
export const bulkNotice = (verb: string, result: BulkResult, titleOf: (id: string) => string): string => {
	const head = result.done.length === 0 ? "Nothing changed." : `${verb} ${plural(result.done.length)}.`
	const refused = result.refused.map((r) => `“${titleOf(r.id)}”: ${r.reason}`)
	return refused.length === 0 ? head : `${head} Couldn’t change ${refused.join(" ")}`
}

/** The workspaces Organize lists: the open ones, pinned first in the person's order, then the rest as listed. */
export const organizeOrder = <W extends { readonly id: string; readonly archived: boolean }>(workspaces: ReadonlyArray<W>, a: Arrangement): ReadonlyArray<W> => {
	const open = workspaces.filter((w) => !w.archived)
	const pinned = a.pinned.flatMap((id) => open.find((w) => w.id === id) ?? [])
	return [...pinned, ...open.filter((w) => !a.pinned.includes(w.id))]
}

/** Where a workspace sits, for its Organize row: its repository, section, Pinned and the status this person chose. */
export const placeOf = (w: { readonly id: string; readonly repo: string }, a: Arrangement, repoName?: string): string =>
	[repoName ?? w.repo, a.sections.find((s) => s.id === a.filed[w.id])?.name, a.pinned.includes(w.id) ? "Pinned" : undefined, chosenWord(a.chosen[w.id]) ?? undefined]
		.filter((p) => p !== undefined).join(" · ")

/** A new section's id: from its name, and unlike any it has. */
export const sectionId = (name: string, sections: ReadonlyArray<{ readonly id: string }>): string => {
	const base = name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "section"
	let id = base
	for (let n = 2; sections.some((s) => s.id === id); n++) id = `${base}-${n}`
	return id
}
