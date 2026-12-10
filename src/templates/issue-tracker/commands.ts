import { Option, Schema } from "effect"
import { type Item, type Property, type SavedView, Value } from "../../domain/Record.ts"
import type { CommandItem } from "../../CommandMenu.ts"
import { issueShortcuts, relationLabels, relationsOf, type RelationKey, relationKeys, statusGlyph } from "./domain/Issue.ts"
import { cycleName, cycleState, type Workspace, activeTeams, emptyWorkspace } from "./domain/Workspace.ts"
import { askRoute, IssueTrackerRoute, MINE, searchRoute } from "./routes.ts"
import { workspaceScope } from "./domain/Ask.ts"
import { issueValues } from "./domain/IssueValues.ts"

// The command menu's commands, shared by every page: Mod+K jumps anywhere and starts a new issue,
// and on one issue it changes that issue's fields and relations too. A command's id is the command
// itself, encoded as JSON by its Schema, so a page decodes a run command with `commandOf` and needs no
// table of its own. A page of choices (`field|status`) isn't a command, and decodes to nothing.

/** What a command asks for. */
export const TrackerCommand = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("go", { route: IssueTrackerRoute }),
	Schema.TaggedStruct("set", { key: Schema.String, value: Value }),
	Schema.TaggedStruct("toggle", { key: Schema.String, value: Schema.String }),
	Schema.TaggedStruct("relate", { key: Schema.Literals(relationKeys), target: Schema.String }),
	/** takes `target` out of a relation: unblocks, unrelates, clears the parent or the duplicate */
	Schema.TaggedStruct("unrelate", { key: Schema.Literals(relationKeys), target: Schema.String }),
	/** archives a finished issue, or brings one back */
	Schema.TaggedStruct("archive", { on: Schema.Boolean }),
	Schema.TaggedStruct("create", {}),
	Schema.TaggedStruct("shortcuts", {}),
])
export type TrackerCommand = typeof TrackerCommand.Type

const CommandId = /* @__PURE__ */ Schema.fromJsonString(TrackerCommand)
const idOf = (command: TrackerCommand): string => Schema.encodeSync(CommandId)(command)
/** A command's id: the command menu runs it, and so does a button given it as its action. */
export const commandId = idOf
const go = (route: IssueTrackerRoute) => idOf({ _tag: "go", route })
/** The command that opens an issue: a search hit for it takes its place. */
export const openIssueId = (issue: string) => go(IssueTrackerRoute.Issue({ params: { id: issue } }))

/** The command that opens the search page on `query`. */
export const searchId = (query: string) => go(searchRoute(query))

/** What a command id asks for, or undefined for a page of choices. */
export const commandOf = (id: string): TrackerCommand | undefined => Option.getOrUndefined(Schema.decodeUnknownOption(CommandId)(id))

/** Jump to any screen, saved view, cycle, project or issue, and start a new issue. */
export const navigationCommands = (issues: ReadonlyArray<Item>, views: ReadonlyArray<SavedView>, workspace: Workspace | undefined, now: string): ReadonlyArray<CommandItem> => {
	const current = workspace?.cycles.find((c) => cycleState(c, now) === "current")
	return [
		{ id: idOf({ _tag: "create" }), label: "New issue", group: "Issues", keywords: ["create", "add"], shortcut: ["C"] },
		{ id: searchId(""), label: "Search issues", group: "Go to", keywords: ["find", "search"] },
		{ id: go(askRoute(workspaceScope)), label: "Ask about the workspace", group: "Go to", keywords: ["ai", "question", "chat", "assistant"] },
		{ id: go(IssueTrackerRoute.Inbox()), label: "Go to Inbox", group: "Go to", shortcut: ["G", "I"] },
		{ id: go(IssueTrackerRoute.MyIssues()), label: "Go to My issues", group: "Go to", shortcut: ["G", "M"] },
		{ id: go(IssueTrackerRoute.Triage()), label: "Go to Triage", group: "Go to", shortcut: ["G", "T"] },
		{ id: go(IssueTrackerRoute.Cycles()), label: "Go to Cycles", group: "Go to", shortcut: ["G", "C"] },
		...(current === undefined ? [] : [{ id: go(IssueTrackerRoute.Cycle({ params: { id: current.id } })), label: `Go to the current cycle (${cycleName(current)})`, group: "Go to", keywords: ["cycle", "sprint"] }]),
		{ id: go(IssueTrackerRoute.Projects()), label: "Go to Projects", group: "Go to", shortcut: ["G", "P"] },
		{ id: go(IssueTrackerRoute.Loops()), label: "Go to Loops", group: "Go to", keywords: ["automation", "agent", "schedule"] },
		{ id: go(IssueTrackerRoute.Roadmap()), label: "Go to Roadmap", group: "Go to", keywords: ["timeline", "plan", "dependencies"] },
		{ id: go(IssueTrackerRoute.Initiatives()), label: "Go to Initiatives", group: "Go to", keywords: ["goal", "initiative"] },
		{ id: go(IssueTrackerRoute.Documents({ search: {} })), label: "Go to Documents", group: "Go to", keywords: ["doc", "spec", "notes"], shortcut: ["G", "D"] },
		{ id: go(IssueTrackerRoute.Customers()), label: "Go to Customers", group: "Go to", keywords: ["customer", "request", "account"] },
		{ id: go(IssueTrackerRoute.Digest({ search: {} })), label: "Go to Weekly digest", group: "Go to", keywords: ["week", "summary", "recap", "shipped"] },
		{ id: go(IssueTrackerRoute.Insights({ search: {} })), label: "Go to Insights", group: "Go to", keywords: ["chart", "velocity", "workload", "cycle time"] },
		{ id: go(IssueTrackerRoute.Settings()), label: "Go to Settings", group: "Go to", keywords: ["members", "invite", "workflow", "sla", "templates", "keys", "import"], shortcut: ["G", "S"] },
		{ id: idOf({ _tag: "shortcuts" }), label: "Keyboard shortcuts", group: "Help", keywords: ["keys", "help"], shortcut: ["?"] },
		...activeTeams(workspace ?? emptyWorkspace).map((t) => ({ id: go(IssueTrackerRoute.Team({ params: { team: t.id } })), label: `${t.name} team`, group: "Teams", keywords: [t.key, "team"] })),
		...views.filter((v) => !v.id.startsWith(MINE)).map((view, index) => ({
			id: go(index === 0 ? IssueTrackerRoute.Issues() : IssueTrackerRoute.View({ params: { view: view.id } })), label: view.label, group: "Views", keywords: ["view"],
		})),
		...(workspace?.projects ?? []).map((p) => ({ id: go(IssueTrackerRoute.Project({ params: { id: p.id } })), label: p.name, group: "Projects", keywords: ["project"], glyph: { _tag: "Swatch" as const, color: p.color } })),
		...(workspace?.initiatives ?? []).map((i) => ({ id: go(IssueTrackerRoute.Initiative({ params: { id: i.id } })), label: i.name, group: "Initiatives", keywords: ["initiative", "goal"] })),
		...issues.map((issue) => {
			const glyph = statusGlyph(workspace?.states ?? [], issueValues(issue).status)
			return {
				id: go(IssueTrackerRoute.Issue({ params: { id: issue.id } })),
				label: issue.title,
				group: "Issues",
				hint: issue.id,
				keywords: [issue.id],
				...(glyph === undefined ? {} : { glyph }),
			}
		}),
	]
}

const relationCommands: ReadonlyArray<readonly [RelationKey, string]> = [
	["blocks", "Mark as blocking…"],
	["blockedBy", "Mark as blocked by…"],
	["related", "Relate to…"],
	["duplicateOf", "Mark as duplicate of…"],
	["parent", "Set parent issue…"],
]

/**
 * Change a field of `issue`, or relate it to another: a page of choices for each, the current one marked.
 * Relations it holds can be taken back, a duplicate mark too; `archive` offers Archive on a finished
 * issue and Unarchive on an archived one.
 */
export const issueCommands = (issue: Item, fields: ReadonlyArray<Property>, issues: ReadonlyArray<Item>, archive?: "archive" | "unarchive" | null): ReadonlyArray<CommandItem> => {
	const out: Array<CommandItem> = []
	const order = ["status", "assignee", "labels", "priority", "estimate", "cycle", "project"]
	for (const key of order) {
		const field = fields.find((f) => f.key === key)
		if (field?.options === undefined) continue
		const shortcut = issueShortcuts.find((s) => s.field === key)
		const current = issue.values[field.key] ?? null
		const parent = `field|${field.key}`
		out.push({ id: parent, label: `Change ${field.label.toLowerCase()}…`, group: "This issue", ...(shortcut === undefined ? {} : { shortcut: [shortcut.key.toUpperCase()] }) })
		const many = field.kind === "multiSelect"
		if (!many && (field.kind === "person" || field.empty !== undefined)) {
			out.push({ id: idOf({ _tag: "set", key: field.key, value: null }), parent, label: field.empty ?? "None", ...(current === null ? { hint: "Current" } : {}) })
		}
		for (const option of field.options) {
			const on = many ? Array.isArray(current) && current.includes(option.value) : option.value === current
			out.push({
				id: idOf(many ? { _tag: "toggle", key: field.key, value: option.value } : { _tag: "set", key: field.key, value: option.value }),
				parent,
				label: option.label,
				keywords: [field.label],
				...(option.glyph === undefined ? {} : { glyph: option.glyph }),
				...(on ? { hint: many ? "✓" : "Current" } : {}),
			})
		}
	}
	const states = fields.find((f) => f.key === "status")?.options ?? []
	for (const [key, label] of relationCommands) {
		const parent = `relation|${key}`
		out.push({ id: parent, label, group: "Relations" })
		for (const other of issues) {
			if (other.id === issue.id) continue
			const glyph = states.find((o) => o.value === issueValues(other).status)?.glyph
			out.push({ id: idOf({ _tag: "relate", key, target: other.id }), parent, label: other.title, hint: other.id, keywords: [other.id], ...(glyph === undefined ? {} : { glyph }) })
		}
	}
	const held = relationsOf(issue).filter((r) => r.key !== "duplicateOf")
	if (held.length > 0) {
		out.push({ id: "relation|remove", label: "Remove relation…", group: "Relations", keywords: ["unrelate", "unblock", "unlink"] })
		for (const { key, target } of held) {
			const found = issues.find((i) => i.id === target)
			const glyph = found === undefined ? undefined : states.find((o) => o.value === issueValues(found).status)?.glyph
			out.push({ id: idOf({ _tag: "unrelate", key, target }), parent: "relation|remove", label: `${relationLabels[key]} ${found?.title ?? target}`, hint: target, keywords: [target, relationLabels[key]], ...(glyph === undefined ? {} : { glyph }) })
		}
	}
	const duplicate = issue.values["duplicateOf"]
	if (typeof duplicate === "string") out.push({ id: idOf({ _tag: "unrelate", key: "duplicateOf", target: duplicate }), label: "Remove duplicate", hint: duplicate, group: "Relations", keywords: ["duplicate", "unmark", "undo"] })
	if (archive === "archive") out.push({ id: idOf({ _tag: "archive", on: true }), label: "Archive issue", group: "This issue", keywords: ["archive", "hide", "done"] })
	if (archive === "unarchive") out.push({ id: idOf({ _tag: "archive", on: false }), label: "Unarchive issue", group: "This issue", keywords: ["archive", "restore"] })
	return out
}

/** The value a relation command asks for: one more issue in a list, or the one issue. */
export const relatedValue = (issue: Item, key: RelationKey, target: string): Value => {
	if (key === "parent" || key === "duplicateOf") return target
	const current = issue.values[key]
	const list = Array.isArray(current) ? current : []
	return list.includes(target) ? list : [...list, target]
}
