import type { Arrangement, ArrangementChange } from "../../../domain/Arrangement.ts"
import type { MenuEntry } from "../../../Menu.ts"
import { CHOSEN_STATUSES, chosenWords } from "../domain/Workspace.ts"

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
