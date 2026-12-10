import type { Item } from "../../../domain/Record.ts"
import { formatCount } from "../../../domain/Format.ts"
import type { MenuEntry } from "../../../Menu.core.ts"
import { issueCopyActions } from "../domain/Issue.ts"
import { canArchive, type Workspace } from "../domain/Workspace.ts"
import { IssueTrackerRoute } from "../routes.ts"

// What a row's or a card's menu offers after its field submenus, on both hosts: copying, starring,
// a copy of the issue or a project made of it, and putting closed issues away. The list or board asks with `RequestedAction` and the issues it's
// for; `rowAction` says what to do.

export const rowMenu: { readonly entries: ReadonlyArray<MenuEntry> } = { entries: [
	{ _tag: "Item", value: "copy-id", label: "Copy ID" },
	{ _tag: "Item", value: "copy-link", label: "Copy link" },
	{ _tag: "Item", value: "copy-branch", label: "Copy branch name" },
	{ _tag: "Separator" },
	{ _tag: "Item", value: "duplicate", label: "Make a copy" },
	{ _tag: "Item", value: "convert", label: "Convert to project" },
	{ _tag: "Separator" },
	{ _tag: "Item", value: "favorite", label: "Add to favorites" },
	{ _tag: "Item", value: "archive", label: "Archive", description: "Done or canceled issues only" },
	{ _tag: "Separator" },
	{ _tag: "Item", value: "delete", label: "Delete", description: "Restorable for 30 days", tone: "danger" },
] }

const copies: Readonly<Record<string, readonly [string, one: string, many: string]>> = {
	"copy-id": ["id", "ID", "IDs"],
	"copy-link": ["link", "link", "links"],
	"copy-branch": ["branch", "branch name", "branch names"],
}

export type RowAction =
	| { readonly _tag: "Copy"; readonly text: string; readonly what: string }
	| { readonly _tag: "Favorite"; readonly issues: ReadonlyArray<{ readonly id: string; readonly label: string }>; readonly toast: string }
	| { readonly _tag: "Archive"; readonly ids: ReadonlyArray<string>; readonly toast: string }
	| { readonly _tag: "Delete"; readonly ids: ReadonlyArray<string>; readonly toast: string }
	| { readonly _tag: "Duplicate"; readonly id: string }
	| { readonly _tag: "Convert"; readonly id: string }
	| { readonly _tag: "Refuse"; readonly toast: string }

/** What a menu pick does to `issues`; `origin` starts a link ("" on a phone). */
export const rowAction = (action: string, issues: ReadonlyArray<Item>, workspace: Pick<Workspace, "states">, origin: string): RowAction | null => {
	if (issues.length === 0) return null
	const one = issues.length === 1 ? issues[0]!.id : formatCount(issues.length, "issue")
	const copy = copies[action]
	if (copy !== undefined) {
		const [id, single, many] = copy
		const text = issues.map((issue) => issueCopyActions(issue, `${origin}${IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: issue.id } }))}`).find((c) => c.id === id)?.value ?? issue.id).join("\n")
		return { _tag: "Copy", text, what: issues.length === 1 ? single : many }
	}
	if (action === "duplicate" || action === "convert") {
		if (issues.length > 1) return { _tag: "Refuse", toast: action === "duplicate" ? "Copy one issue at a time." : "Convert one issue at a time." }
		return { _tag: action === "duplicate" ? "Duplicate" : "Convert", id: issues[0]!.id }
	}
	if (action === "favorite") return { _tag: "Favorite", issues: issues.map((i) => ({ id: i.id, label: `${i.id} ${i.title}` })), toast: `Added ${one} to favorites` }
	if (action === "delete") return { _tag: "Delete", ids: issues.map((i) => i.id), toast: `Deleted ${one}` }
	if (action === "archive") {
		const closed = issues.filter((i) => canArchive(workspace.states, i))
		if (closed.length === 0) return { _tag: "Refuse", toast: "Only done or canceled issues can be archived." }
		return { _tag: "Archive", ids: closed.map((i) => i.id), toast: `Archived ${closed.length === 1 ? closed[0]!.id : formatCount(closed.length, "issue")}` }
	}
	return null
}

/** The toast after a copy. */
export const copiedToast = (copied: boolean, what: string) => (copied ? `Copied ${what}` : `Couldn’t copy the ${what}`)

/** The columns a board hides, kept by the field it groups by: after `group` is hidden or shown again. */
export const withColumn = (hidden: Readonly<Record<string, ReadonlyArray<string>>>, by: string, group: string, hide: boolean) => {
	const was = (hidden[by] ?? []).filter((g) => g !== group)
	return { ...hidden, [by]: hide ? [...was, group] : was }
}
