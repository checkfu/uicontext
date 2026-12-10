import type { CommandItem } from "../../../CommandMenu.core.ts"
import { searchChats } from "../domain/Search.ts"
import { fileStats, running, statusOf, type Workspace } from "../domain/Workspace.ts"
import type { Pane } from "../routes.ts"

// The studio's command menu (Mod+K): the open workspace's next steps, every workspace to jump to, and,
// as the person types, what every chat said. A command's id says what it does: "open:<workspace>",
// "pane:<pane>", "hit:<workspace>:<chat>:<n>", "act:stop", "new", "usage", "home".

const where = { asked: "You asked", answered: "Agent answered", queued: "Queued", attached: "Attached", workspace: "Workspace" } as const

const panes: ReadonlyArray<readonly [Pane | "chat", string, ReadonlyArray<string>]> = [
	["chat", "Show the chat", ["conversation", "agent"]],
	["changes", "Show the changes", ["diff", "review", "files changed"]],
	["checks", "Show the checks", ["ci", "tests", "pull request"]],
	["terminal", "Show the terminal", ["shell", "output", "logs"]],
	["files", "Show the files", ["tree", "editor"]],
	["history", "Show the checkpoints", ["restore", "fork", "undo"]],
]

/** What the menu lists, for the workspace open (if any) and what's typed. */
export const studioCommands = (workspaces: ReadonlyArray<Workspace>, current: string | undefined, query: string, settings = false): ReadonlyArray<CommandItem> => {
	const w = current === undefined ? undefined : workspaces.find((x) => x.id === current)
	const here: Array<CommandItem> = []
	if (w !== undefined) {
		const status = statusOf(w)
		const pr = w.pullRequest
		if (running(w)) here.push({ id: "act:stop", label: "Stop the agent", group: w.title, keywords: ["cancel", "halt"], shortcut: ["⌘", "."] })
		if (pr === null && fileStats(w).length > 0 && !w.archived) here.push({ id: "act:pull-request", label: "Create pull request", group: w.title, keywords: ["pr", "push", "open"] })
		if (status === "ready") here.push({ id: "act:merge", label: "Merge", group: w.title, keywords: ["ship", "land"], consequential: true })
		here.push(...panes.map(([pane, label, keywords]) => ({ id: `pane:${pane}`, label, group: w.title, keywords: [...keywords] })))
	}
	const go: Array<CommandItem> = [
		{ id: "new", label: "New workspace", group: "Go to", keywords: ["start", "task", "agent", "branch"], shortcut: ["N"] },
		...workspaces.filter((x) => !x.archived && x.id !== current).map((x) => ({ id: `open:${x.id}`, label: x.title, group: "Go to", keywords: [x.branch, x.repo], hint: x.repo })),
		{ id: "home", label: "All workspaces", group: "Go to", keywords: ["home", "list"] },
		{ id: "reviews", label: "Reviews", group: "Go to", keywords: ["pull request", "review", "approve", "code review"] },
		{ id: "usage", label: "Usage", group: "Go to", keywords: ["cost", "spend", "tokens", "budget"] },
		{ id: "artifacts", label: "Artifacts", group: "Go to", keywords: ["pages", "html", "publish", "share", "report"] },
		{ id: "routines", label: "Routines", group: "Go to", keywords: ["schedule", "cron", "every", "event", "automate"] },
		...(settings ? [{ id: "settings", label: "Settings", group: "Go to", keywords: ["setup", "environment", "prompts", "apps", "limit"] }] : []),
	]
	// the query keeps a hit listed: it matched words the menu's own filter doesn't see
	const hits = searchChats(workspaces, query).map((hit, i) => ({
		id: `hit:${hit.workspace}:${hit.chat}:${i}`,
		label: hit.snippet,
		group: "In chats",
		keywords: [query],
		hint: `${where[hit.where]} · ${workspaces.find((x) => x.id === hit.workspace)?.title ?? ""}`,
	}))
	return [...here, ...go, ...hits]
}

/** What a command id asks for. */
export type StudioCommand =
	| { readonly _tag: "Open"; readonly workspace: string }
	| { readonly _tag: "Pane"; readonly pane: Pane | "chat" }
	| { readonly _tag: "Act"; readonly action: "stop" | "pull-request" | "merge" }
	| { readonly _tag: "New" }
	| { readonly _tag: "Home" }
	| { readonly _tag: "Reviews" }
	| { readonly _tag: "Usage" }
	| { readonly _tag: "Artifacts" }
	| { readonly _tag: "Routines" }
	| { readonly _tag: "Settings" }

export const commandOf = (id: string): StudioCommand | null => {
	const [kind, a] = id.split(":")
	switch (kind) {
		case "open": return a === undefined ? null : { _tag: "Open", workspace: a }
		case "hit": return a === undefined ? null : { _tag: "Open", workspace: a }
		case "pane": {
			const pane = panes.find(([p]) => p === a)?.[0]
			return pane === undefined ? null : { _tag: "Pane", pane }
		}
		case "act": return a === "stop" || a === "pull-request" || a === "merge" ? { _tag: "Act", action: a } : null
		case "new": return { _tag: "New" }
		case "home": return { _tag: "Home" }
		case "reviews": return { _tag: "Reviews" }
		case "usage": return { _tag: "Usage" }
		case "artifacts": return { _tag: "Artifacts" }
		case "routines": return { _tag: "Routines" }
		case "settings": return { _tag: "Settings" }
		default: return null
	}
}
