import { Option, Schema } from "effect"
import { type Item, type Property, type PropertyOption, type SavedView, Value } from "../../domain/Record.ts"
import type { CommandItem } from "../../CommandMenu.core.ts"
import type { MenuEntry } from "../../Menu.core.ts"
import { snoozeChoices } from "./domain/Inbox.ts"
import { issueShortcuts, relationLabels, relationsOf, type RelationKey, relationKeys, statusGlyph } from "./domain/Issue.ts"
import { cycleName, cycleState, type Workspace, activeTeams, emptyWorkspace, isDeleted } from "./domain/Workspace.ts"
import { IssueTrackerRoute, MINE, searchRoute } from "./routes.ts"
import { issueValues } from "./domain/IssueValues.ts"

// The command menu's commands, shared by every page: Mod+K jumps anywhere and starts a new issue,
// and on one issue it changes that issue's fields and relations too. A command's id is the command
// itself, encoded as JSON by its Schema, so a page decodes a run command with `commandOf` and needs no
// table of its own. A page of choices (`field|status`) isn't a command, and decodes to nothing.

/** The group of commands that act on the open issue: the command menu puts it first there. */
export const ISSUE_GROUP = "This issue"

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
	/** deletes an issue, or restores a deleted one */
	Schema.TaggedStruct("delete", { on: Schema.Boolean }),
	/** a new issue like this one */
	Schema.TaggedStruct("copy", {}),
	/** a project made of the issue, which goes to the trash */
	Schema.TaggedStruct("convert", {}),
	/** the description's earlier versions */
	Schema.TaggedStruct("history", {}),
	/** back in the inbox at `until` */
	Schema.TaggedStruct("remind", { until: Schema.String, label: Schema.String }),
	Schema.TaggedStruct("create", {}),
	Schema.TaggedStruct("shortcuts", {}),
	/** stars or unstars what the page shows: a view or a team */
	Schema.TaggedStruct("favorite", { kind: Schema.String, target: Schema.String, label: Schema.String, on: Schema.Boolean }),
])
export type TrackerCommand = typeof TrackerCommand.Type

const CommandId = /* @__PURE__ */ Schema.fromJsonString(TrackerCommand)
const idOf = (command: TrackerCommand): string => Schema.encodeSync(CommandId)(command)
/** A command's id: the command menu runs it, and so does a button given it as its action. */
export const commandId = idOf
const go = (route: IssueTrackerRoute) => idOf({ _tag: "go", route })

// Ten thousand issues make tens of thousands of commands (open each, relate to each). Their ids are
// kept, and each list is made once for the same inputs, so a page drawn again (a key typed in it)
// hands its menu the same list, which the menu then doesn't compare item by item.
const ids = new Map<string, string>()
const keptId = (key: string, make: () => string): string => {
	const found = ids.get(key)
	if (found !== undefined) return found
	if (ids.size >= 200_000) ids.clear()
	const id = make()
	ids.set(key, id)
	return id
}

/** `make`, answered from the last call while every argument is the same; one last call per object at `keyAt`. */
const once = <A extends ReadonlyArray<unknown>, R>(keyAt: number, make: (...args: A) => R) => {
	const last = new WeakMap<object, { readonly args: A; readonly result: R }>()
	return (...args: A): R => {
		const key = args[keyAt] as object
		const hit = last.get(key)
		if (hit !== undefined && hit.args.length === args.length && hit.args.every((a, i) => a === args[i])) return hit.result
		const result = make(...args)
		last.set(key, { args, result })
		return result
	}
}

/** The command that opens an issue: a search hit for it takes its place. */
export const openIssueId = (issue: string) => keptId(`go\0${issue}`, () => go(IssueTrackerRoute.Issue({ params: { id: issue } })))
const relateId = (key: RelationKey, target: string) => keptId(`relate\0${key}\0${target}`, () => idOf({ _tag: "relate", key, target }))

/** One page's commands and the shared ones, as one list: the same list while both are the same. */
export const joinCommands: (first: ReadonlyArray<CommandItem>, rest: ReadonlyArray<CommandItem>) => ReadonlyArray<CommandItem> =
	/* @__PURE__ */ once(0, (first: ReadonlyArray<CommandItem>, rest: ReadonlyArray<CommandItem>) => (first.length === 0 ? rest : [...first, ...rest]))

/** The command that opens the search page on `query`. */
export const searchId = (query: string) => go(searchRoute(query))

/** What a command id asks for, or undefined for a page of choices. */
export const commandOf = (id: string): TrackerCommand | undefined => Option.getOrUndefined(Schema.decodeUnknownOption(CommandId)(id))

/** Jump to any screen, saved view, cycle, project or issue, and start a new issue. */
export const navigationCommands: (issues: ReadonlyArray<Item>, views: ReadonlyArray<SavedView>, workspace: Workspace | undefined, now: string) => ReadonlyArray<CommandItem> =
	/* @__PURE__ */ once(0, (issues: ReadonlyArray<Item>, views: ReadonlyArray<SavedView>, workspace: Workspace | undefined, now: string) => {
	const current = workspace?.cycles.find((c) => cycleState(c, now) === "current")
	return [
		{ id: idOf({ _tag: "create" }), label: "New issue", group: "Issues", keywords: ["create", "add"], shortcut: ["C"] },
		{ id: searchId(""), label: "Search issues", group: "Go to", keywords: ["find", "search"] },
		{ id: go(IssueTrackerRoute.Inbox()), label: "Go to Inbox", group: "Go to", shortcut: ["G", "I"] },
		{ id: go(IssueTrackerRoute.MyIssues()), label: "Go to My issues", group: "Go to", shortcut: ["G", "M"] },
		{ id: go(IssueTrackerRoute.Triage()), label: "Go to Triage", group: "Go to", shortcut: ["G", "T"] },
		{ id: go(IssueTrackerRoute.Cycles()), label: "Go to Cycles", group: "Go to", shortcut: ["G", "C"] },
		...(current === undefined ? [] : [{ id: go(IssueTrackerRoute.Cycle({ params: { id: current.id } })), label: `Go to the current cycle (${cycleName(current)})`, group: "Go to", keywords: ["cycle", "sprint"] }]),
		{ id: go(IssueTrackerRoute.Projects()), label: "Go to Projects", group: "Go to", shortcut: ["G", "P"] },
		{ id: go(IssueTrackerRoute.Archive()), label: "Go to Archive", group: "Go to", keywords: ["archived", "unarchive"] },
		{ id: go(IssueTrackerRoute.Deleted()), label: "Go to Recently deleted", group: "Go to", keywords: ["trash", "restore", "deleted"] },
		{ id: go(IssueTrackerRoute.Settings()), label: "Go to Settings", group: "Go to", keywords: ["members", "invite", "workflow", "templates", "keys", "import"], shortcut: ["G", "S"] },
		{ id: idOf({ _tag: "shortcuts" }), label: "Keyboard shortcuts", group: "Help", keywords: ["keys", "help"], shortcut: ["?"] },
		...activeTeams(workspace ?? emptyWorkspace).map((t) => ({ id: go(IssueTrackerRoute.Team({ params: { team: t.id } })), label: `${t.name} team`, group: "Teams", keywords: [t.key, "team"] })),
		...views.filter((v) => !v.id.startsWith(MINE)).map((view, index) => ({
			id: go(index === 0 ? IssueTrackerRoute.Issues() : IssueTrackerRoute.View({ params: { view: view.id } })), label: view.label, group: "Views", keywords: ["view"],
		})),
		...(workspace?.projects ?? []).map((p) => ({ id: go(IssueTrackerRoute.Project({ params: { id: p.id } })), label: p.name, group: "Projects", keywords: ["project"], glyph: { _tag: "Swatch" as const, color: p.color } })),
		...issues.map((issue) => {
			const glyph = statusGlyph(workspace?.states ?? [], issueValues(issue).status)
			return {
				id: openIssueId(issue.id),
				label: issue.title,
				group: "Issues",
				hint: issue.id,
				keywords: [issue.id],
				...(glyph === undefined ? {} : { glyph }),
			}
		}),
	]
})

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
export const issueCommands: (issue: Item, fields: ReadonlyArray<Property>, issues: ReadonlyArray<Item>, archive?: "archive" | "unarchive" | null) => ReadonlyArray<CommandItem> =
	/* @__PURE__ */ once(2, (issue: Item, fields: ReadonlyArray<Property>, issues: ReadonlyArray<Item>, archive?: "archive" | "unarchive" | null) => {
	const out: Array<CommandItem> = []
	const order = ["status", "assignee", "labels", "priority", "estimate", "cycle", "project"]
	for (const key of order) {
		const field = fields.find((f) => f.key === key)
		if (field?.options === undefined) continue
		const shortcut = issueShortcuts.find((s) => s.field === key)
		const current = issue.values[field.key] ?? null
		const parent = `field|${field.key}`
		out.push({ id: parent, label: `Change ${field.label.toLowerCase()}…`, group: ISSUE_GROUP, ...(shortcut === undefined ? {} : { shortcut: [shortcut.key.toUpperCase()] }) })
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
		out.push({ id: `relation|${key}`, label, group: "Relations" })
		for (const choice of relationChoices(issues, states)[key]) if (choice.hint !== issue.id) out.push(choice)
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
	if (archive === "archive") out.push({ id: idOf({ _tag: "archive", on: true }), label: "Archive issue", group: ISSUE_GROUP, keywords: ["archive", "hide", "done"] })
	if (archive === "unarchive") out.push({ id: idOf({ _tag: "archive", on: false }), label: "Unarchive issue", group: ISSUE_GROUP, keywords: ["archive", "restore"] })
	if (!isDeleted(issue)) out.push(
		{ id: idOf({ _tag: "copy" }), label: "Make a copy", group: ISSUE_GROUP, keywords: ["duplicate", "clone", "copy"] },
		{ id: idOf({ _tag: "convert" }), label: "Convert to project", group: ISSUE_GROUP, keywords: ["project", "promote", "convert"] },
		{ id: idOf({ _tag: "history" }), label: "Show description history", group: ISSUE_GROUP, keywords: ["versions", "history", "restore", "description"] },
	)
	out.push(isDeleted(issue)
		? { id: idOf({ _tag: "delete", on: false }), label: "Restore issue", group: ISSUE_GROUP, keywords: ["undelete", "trash", "restore"] }
		: { id: idOf({ _tag: "delete", on: true }), label: "Delete issue", group: ISSUE_GROUP, keywords: ["remove", "trash"] })
	return out
})

/** The issue's "…" menu: a copy, a reminder, a project made of it, its description's history, and Delete last, apart. A deleted issue has none: its banner restores it. */
export const issueMore: (issue: Item, now: string) => ReadonlyArray<MenuEntry> = /* @__PURE__ */ once(0, (issue: Item, now: string): ReadonlyArray<MenuEntry> => isDeleted(issue) ? [] : [
	{ _tag: "Item", value: idOf({ _tag: "copy" }), label: "Make a copy" },
	{ _tag: "Submenu", value: "remind", label: "Remind me", entries: snoozeChoices(now).map((c) => ({ _tag: "Item" as const, value: idOf({ _tag: "remind", until: c.until, label: c.label }), label: c.label })) },
	{ _tag: "Item", value: idOf({ _tag: "convert" }), label: "Convert to project" },
	{ _tag: "Item", value: idOf({ _tag: "history" }), label: "Show description history" },
	{ _tag: "Separator" },
	{ _tag: "Item", value: idOf({ _tag: "delete", on: true }), label: "Delete issue", tone: "danger" },
])

/** Each relation's page of issues to pick, made once for a list of issues; the issue itself is left out where it's shown. */
const relationChoices = /* @__PURE__ */ once(
	0,
	(issues: ReadonlyArray<Item>, states: ReadonlyArray<PropertyOption>): Readonly<Record<RelationKey, ReadonlyArray<CommandItem>>> => {
		const glyphs = new Map(states.flatMap((o) => (o.glyph === undefined ? [] : [[o.value, o.glyph] as const])))
		const choices = (key: RelationKey): ReadonlyArray<CommandItem> => issues.map((other): CommandItem => {
			const glyph = glyphs.get(issueValues(other).status as string)
			return { id: relateId(key, other.id), parent: `relation|${key}`, label: other.title, hint: other.id, keywords: [other.id], ...(glyph === undefined ? {} : { glyph }) }
		})
		return Object.fromEntries(relationKeys.map((key) => [key, choices(key)])) as Record<RelationKey, ReadonlyArray<CommandItem>>
	},
)

/** The value a relation command asks for: one more issue in a list, or the one issue. */
export const relatedValue = (issue: Item, key: RelationKey, target: string): Value => {
	if (key === "parent" || key === "duplicateOf") return target
	const current = issue.values[key]
	const list = Array.isArray(current) ? current : []
	return list.includes(target) ? list : [...list, target]
}
