import { Query } from "effect/ui"
import { RecordLink } from "../../../RecordLinks.core.ts"
import type { CopyAction } from "../../../CopyActions.core.ts"
import { Schema } from "effect"
import { PullRequestCheck } from "../../../domain/Checks.ts"
import type { Actor } from "../../../domain/Actor.ts"
import { Item, SavedView, Value, View, type FieldShortcut, type Property, type PropertyOption } from "../../../domain/Record.ts"
import { ActivityEntry } from "../../../domain/Activity.ts"
import { Block } from "../../../Blocks.ts"
import { CommentThread } from "../../../domain/Comment.ts"
import { Citation } from "../../../domain/Citation.ts"
import { categoryOf, stateOf, stateOptions, type WorkflowState } from "../../../domain/Workflow.ts"
import { cycleName, defaultLabels, defaultStates, people, teams, type Workspace } from "./Workspace.ts"
import { labelChoices } from "../../../domain/Labels.ts"

// The issue tracker's unit of work. An issue is a Record (`Item`): a title, its key (WEB-42) as both
// id and prefix, and its field values. The fields, their choices and the keyboard shortcuts are
// configuration the app owns; change them here and every view, board column and picker follows.
//
// Besides the fields, an issue's values carry what the app reads but nobody edits as a field:
// `created` and `creator`, `source` (where a triaged request came from), `subscribers`, and the
// times its status first moved (`startedAt`, `completedAt`) and it joined its cycle (`added`).

export const Issue = Item
export type Issue = Item

/** An issue as its page shows it: the description's blocks, the discussion, and what changed. */
/** A pull request that works on an issue, as the code host reports it. */
export const IssuePullRequest = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "#482" */
	number: Schema.String,
	title: Schema.String,
	href: Schema.String,
	repository: Schema.String,
	head: Schema.String,
	base: Schema.String,
	state: Schema.Literals(["draft", "open", "merged", "closed"]),
	diff: Schema.Struct({ additions: Schema.Number, deletions: Schema.Number, files: Schema.Number }),
	checks: Schema.Array(PullRequestCheck),
	review: Schema.Struct({ state: Schema.Literals(["none", "requested", "approved", "changes", "commented"]), text: Schema.optional(Schema.String) }),
	/** who opened it: "Opened by Ines" */
	author: Schema.String,
})
export type IssuePullRequest = typeof IssuePullRequest.Type

/** What stops a pull request from merging, or null: it isn't open, a required check hasn't passed, or nobody approved it. */
export const mergeProblem = (pr: IssuePullRequest) => {
	if (pr.state === "draft") return "It’s still a draft."
	if (pr.state !== "open") return `It’s already ${pr.state}.`
	if (pr.checks.some((c) => c.required === true && c.status !== "passed")) return "Required checks must pass first."
	if (pr.review.state !== "approved") return "It needs an approving review."
	return null
}

/** A pull request in a line: "#482 · Open · 2 of 3 checks passed". */
export const pullRequestLine = (pr: IssuePullRequest) => {
	const ran = pr.checks.filter((c) => c.status !== "skipped")
	const passed = ran.filter((c) => c.status === "passed").length
	const state = { draft: "Draft", open: "Open", merged: "Merged", closed: "Closed" }[pr.state]
	return [pr.number, state, ran.length === 0 ? null : `${passed} of ${ran.length} checks passed`].filter((x) => x !== null).join(" · ")
}

/** A summary of an issue's comments, as last written, and how many comments it read. */
export const DiscussionSummary = /* @__PURE__ */ Schema.Struct({
	text: Schema.String,
	sources: Schema.Array(Citation),
	generatedAt: Schema.String,
	comments: Schema.Number,
})
export type DiscussionSummary = typeof DiscussionSummary.Type

/** How many comments a discussion has, replies included. */
export const commentCount = (threads: ReadonlyArray<CommentThread>) => threads.reduce((n, t) => n + t.comments.length, 0)

const firstSentence = (body: string) => {
	const plain = body.replace(/`([^`]+)`/gu, "$1").replace(/\*\*|__|~~/gu, "").replace(/\s+/gu, " ").trim()
	const end = plain.search(/[.!?](\s|$)/u)
	const sentence = end === -1 ? plain : plain.slice(0, end + 1)
	return sentence.length > 140 ? `${sentence.slice(0, 139).trimEnd()}…` : sentence
}

/**
 * The sample's summary of a discussion: each thread's opening point and where it ended, citing the
 * comments it used. A real app asks a model; this stands in with the same shape.
 */
export const summarizeDiscussion = (threads: ReadonlyArray<CommentThread>, at: string): DiscussionSummary => {
	const sources: Array<Citation> = []
	const cite = (c: CommentThread["comments"][number]) => {
		sources.push({ id: c.id, label: String(sources.length + 1), title: `${c.actor.name}’s comment`, kind: "comment", snippet: firstSentence(c.body) })
		return `[${sources.length}]`
	}
	const open = threads.filter((t) => t.resolved !== true && t.comments.length > 0)
	const lines = open.map((t) => {
		const first = t.comments[0]!
		const last = t.comments.at(-1)!
		const opening = `- **${first.actor.name}:** ${firstSentence(first.body)} ${cite(first)}`
		return last === first ? opening : `${opening}\n  ${last.actor.name} answered: ${firstSentence(last.body)} ${cite(last)}`
	})
	const resolved = threads.length - open.length
	const text = [
		lines.length === 0 ? "Every thread is resolved." : `${open.length === 1 ? "One open thread" : `${open.length} open threads`}:`,
		...lines,
		...(resolved > 0 ? [`${resolved === 1 ? "One more thread is" : `${resolved} more threads are`} resolved.`] : []),
	].join("\n")
	return { text, sources, generatedAt: at, comments: commentCount(threads) }
}

/** A file on an issue: where it is, and who put it there when. */
export const IssueFile = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	type: Schema.String,
	size: Schema.Number,
	uri: Schema.String,
	/** a voice note's length, in seconds */
	seconds: Schema.optional(Schema.Number),
	by: Schema.String,
	at: Schema.String,
})
export type IssueFile = typeof IssueFile.Type

/** The description as someone left it: a session's edits by one person fold into one version. */
export const DescriptionVersion = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** a person's id */
	author: Schema.String,
	/** ISO time of the version's last edit */
	at: Schema.String,
	blocks: Schema.Array(Block),
})
export type DescriptionVersion = typeof DescriptionVersion.Type

export const IssueDetail = /* @__PURE__ */ Schema.Struct({
	issue: Item,
	description: Schema.Array(Block),
	/** each top-level comment with its replies */
	threads: Schema.Array(CommentThread),
	/** oldest first */
	activity: Schema.Array(ActivityEntry),
	/** the pull requests, designs and docs it points at */
	links: Schema.Array(RecordLink),
	/** the pull requests that work on it */
	pullRequests: Schema.Array(IssuePullRequest),
	/** the discussion's summary, once someone asked for one */
	summary: Schema.NullOr(DiscussionSummary),
	/** the files it carries: pictures, PDFs and voice notes it was written from */
	files: Schema.Array(IssueFile),
})
export type IssueDetail = typeof IssueDetail.Type

/** A comment to post: a reply in `thread`, or a new thread when it's null. */
export const NewComment = /* @__PURE__ */ Schema.Struct({
	issue: Schema.String,
	thread: Schema.NullOr(Schema.String),
	body: Schema.String,
	/** the people the comment @-mentions, by id: they're subscribed to the issue */
	mentions: Schema.optional(Schema.Array(Schema.String)),
})
export type NewComment = typeof NewComment.Type

/** What a new issue starts with: a title, its fields (`team` picks its key), and a description in Markdown. */
export const NewIssue = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	values: Schema.Record(Schema.String, Value),
	description: Schema.optional(Schema.String),
	/** files it starts with: what it was written from */
	files: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, type: Schema.String, size: Schema.Number, uri: Schema.String, seconds: Schema.optional(Schema.Number) }))),
})
export type NewIssue = typeof NewIssue.Type

/** One field change on one issue. `before` is what the person saw as they changed it: a field changed since then is refused. */
export const IssueEdit = /* @__PURE__ */ Schema.Struct({ id: Schema.String, key: Schema.String, value: Value, before: Schema.optional(Value) })
export type IssueEdit = typeof IssueEdit.Type

/** A saved view to store: a new one (id null) or a change to an existing one. */
/** A saved view to keep: a new one (`id` null) or one saved over. `of: "projects"` makes a new one the projects list's. */
export const ViewDraft = /* @__PURE__ */ Schema.Struct({ id: Schema.NullOr(Schema.String), label: Schema.String, view: View, of: Schema.optional(Schema.Literal("projects")) })
export type ViewDraft = typeof ViewDraft.Type

/** What triage decides about an incoming issue. */
export const TriageDecision = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Accept", {}),
	Schema.TaggedStruct("Decline", {}),
	/** a duplicate: closes it as a duplicate of `into` */
	Schema.TaggedStruct("Merge", { into: Schema.String }),
])
export type TriageDecision = typeof TriageDecision.Type

export class IssueNotFound extends Schema.TaggedError<IssueNotFound>()("IssueNotFound", { id: Schema.String }) {}

/** The backend refused a change: `reason` is the sentence to show. */
export class IssueRefused extends Schema.TaggedError<IssueRefused>()("IssueRefused", { reason: Schema.String }) {}

/** Every query of issues carries this tag; a write invalidates it. */
export const IssuesTag = Query.Tag("issue-tracker/issues")
/** the new issues closed before they were created */
export const IssueDraftsTag = Query.Tag("issue-tracker/issue-drafts")
/** Every query of saved views carries this tag. */
export const ViewsTag = Query.Tag("issue-tracker/views")

export { SavedView }

// --- fields ---------------------------------------------------------------------------------------

/** The default workflow's states as choices. A workspace's own come from `stateOptions(workspace.states)`. */
export const statusOptions: ReadonlyArray<PropertyOption> = stateOptions(defaultStates)

export const priorityOptions: ReadonlyArray<PropertyOption> = [
	{ value: "urgent", label: "Urgent", glyph: { _tag: "Bars", level: 3, alert: true, label: "Urgent" } },
	{ value: "high", label: "High", glyph: { _tag: "Bars", level: 3, label: "High" } },
	{ value: "medium", label: "Medium", glyph: { _tag: "Bars", level: 2, label: "Medium" } },
	{ value: "low", label: "Low", glyph: { _tag: "Bars", level: 1, label: "Low" } },
]

/** The starting labels as choices; a workspace's own come from `labelChoices(workspace.labels)`. */
export const labelOptions: ReadonlyArray<PropertyOption> = labelChoices(defaultLabels)

/** Points, on the usual doubling scale. */
export const estimateOptions: ReadonlyArray<PropertyOption> = [1, 2, 3, 5, 8].map((n) => ({
	value: String(n), label: String(n), glyph: { _tag: "Text", text: "◮" },
}))

export const personOptions: ReadonlyArray<PropertyOption> = people.map((p) => ({
	value: p.id, label: p.name, glyph: { _tag: "Person", id: p.id, name: p.name, agent: false },
}))

export const teamOptions: ReadonlyArray<PropertyOption> = teams.map((t) => ({ value: t.id, label: t.name, glyph: { _tag: "Swatch", color: t.color } }))

/** The team field's choices, by the teams' current names; an archived team stays for the issues that name it. */
const liveTeamOptions = (workspace: Workspace): ReadonlyArray<PropertyOption> =>
	workspace.teams.map((t) => ({ value: t.id, label: t.name, glyph: { _tag: "Swatch", color: t.color } }))

/** The relation fields: the kit edits them as searchable pickers of other issues. */
export const relationKeys = ["parent", "blocks", "blockedBy", "duplicateOf", "related"] as const
export type RelationKey = (typeof relationKeys)[number]
export const relationLabels: Record<RelationKey, string> = { parent: "Parent", blocks: "Blocks", blockedBy: "Blocked by", duplicateOf: "Duplicate of", related: "Related to" }

/** How a toast says a relation was taken back: "WEB-3: no longer blocking WEB-7". */
export const unrelatedPhrase: Record<RelationKey, string> = { parent: "a sub-issue of", blocks: "blocking", blockedBy: "blocked by", duplicateOf: "a duplicate of", related: "related to" }

/**
 * What a toast says about archiving, or about a relation taken back ("WEB-3: no longer blocking
 * WEB-7"); undefined for any other edit, which `describeChange` says.
 */
export const editSaid = (change: { readonly item: string; readonly key: string; readonly before: Value; readonly after: Value }): string | undefined => {
	if (change.key === "archivedAt") return `${change.after === null ? "Unarchived" : "Archived"} ${change.item}`
	if (change.key === "deletedAt") return `${change.after === null ? "Restored" : "Deleted"} ${change.item}`
	if (!(relationKeys as ReadonlyArray<string>).includes(change.key)) return undefined
	const list = (v: Value) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : [])
	const gone = list(change.before).find((x) => !list(change.after).includes(x))
	return gone === undefined ? undefined : `${change.item}: no longer ${unrelatedPhrase[change.key as RelationKey]} ${gone}`
}

/** The issues `issue` names in a relation, by relation. */
export const relationsOf = (issue: Item): ReadonlyArray<{ readonly key: RelationKey; readonly target: string }> =>
	relationKeys.flatMap((key) => {
		const v = issue.values[key]
		return (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).map((target) => ({ key, target: String(target) }))
	})

/** What a relation is once `target` leaves it: the list without it, or no issue. */
export const unrelatedValue = (issue: Item, key: RelationKey, target: string): Value => {
	if (key === "parent" || key === "duplicateOf") return null
	const current = issue.values[key]
	return (Array.isArray(current) ? current : []).filter((x) => x !== target)
}

/** Each relation's other side: blocking WEB-3 means WEB-3 is blocked by this one. */
export const inverseRelation: Record<RelationKey, RelationKey | null> = {
	parent: null, blocks: "blockedBy", blockedBy: "blocks", duplicateOf: null, related: "related",
}

const fieldCache = new WeakMap<Workspace, WeakMap<ReadonlyArray<Item>, ReadonlyArray<Property>>>()

/**
 * The fields over a workspace's cycles, projects and issues, whose choices are data. The same
 * inputs give the same array, so the record views keep their cached layout between renders.
 */
export const issueFieldsFor = (workspace: Workspace, issues: ReadonlyArray<Item>): ReadonlyArray<Property> => {
	const byIssues = fieldCache.get(workspace) ?? new WeakMap()
	fieldCache.set(workspace, byIssues)
	const cached = byIssues.get(issues)
	if (cached !== undefined) return cached
	const fields = buildFields(workspace, issues)
	byIssues.set(issues, fields)
	return fields
}

const buildFields = (workspace: Workspace, issues: ReadonlyArray<Item>): ReadonlyArray<Property> => {
	const linkable = issues.map((i) => ({ value: i.id, label: `${i.id} ${i.title}` }))
	const relation = (key: RelationKey, label: string, multiple: boolean): Property => ({
		key, label, kind: "relation", relation: { target: "Issues", multiple }, options: linkable, empty: "None",
	})
	return [
		{ key: "status", label: "Status", kind: "select", options: stateOptions(workspace.states) },
		{ key: "priority", label: "Priority", kind: "select", options: priorityOptions, empty: "No priority", emptyAs: "dash" },
		{ key: "assignee", label: "Assignee", kind: "person", empty: "Unassigned", emptyAs: "ring", options: personOptions },
		{ key: "estimate", label: "Estimate", kind: "select", options: estimateOptions, empty: "No estimate" },
		{ key: "labels", label: "Labels", kind: "multiSelect", options: labelChoices(workspace.labels), empty: "No labels", create: "New label" },
		{ key: "cycle", label: "Cycle", kind: "select", empty: "No cycle", options: workspace.cycles.map((c) => ({
			value: c.id, label: cycleName(c), glyph: { _tag: "Ring", color: "#6366f1", progress: 0.5, label: cycleName(c) },
		})) },
		{ key: "project", label: "Project", kind: "select", empty: "No project", options: workspace.projects.map((p) => ({
			value: p.id, label: p.name, glyph: { _tag: "Swatch", color: p.color },
		})) },
		{ key: "milestone", label: "Milestone", kind: "select", empty: "No milestone", options: workspace.projects.flatMap((p) => p.milestones.map((m) => ({
			value: m.id, label: m.name, glyph: { _tag: "Text", text: "◇" },
		}))) },
		{ key: "team", label: "Team", kind: "select", options: liveTeamOptions(workspace) },
		// the calendar's quick picks for a due date
		{ key: "due", label: "Due date", kind: "date", presets: [{ label: "Tomorrow", words: "tomorrow" }, { label: "Next Monday", words: "next mon" }, { label: "In 2 weeks", words: "in 2 weeks" }] },
		{ key: "start", label: "Start date", kind: "date" },
		{ key: "created", label: "Created", kind: "date", readOnly: "Set when the issue is created" },
		{ key: "creator", label: "Creator", kind: "person", options: personOptions, empty: "Intake", readOnly: "Set when the issue is created" },
		{ key: "subscribers", label: "Subscribers", kind: "multiSelect", options: personOptions, empty: "Nobody" },
		relation("parent", "Parent issue", false),
		relation("blocks", "Blocks", true),
		relation("blockedBy", "Blocked by", true),
		relation("duplicateOf", "Duplicate of", false),
		relation("related", "Related", true),
	]
}

/** The fields an issue's page shows, in order: the ones it always has, then the ones it uses. */
export const issuePanel = (issue: Item) => [
	"status", "priority", "assignee", "estimate", "labels", "cycle", "project", ...(issue.values["project"] == null ? [] : ["milestone"]), "due",
	...relationKeys.filter((key) => { const v = issue.values[key]; return Array.isArray(v) ? v.length > 0 : v != null }),
	"team", "created",
]

/** The fields a list or board shows by default; the rest are a Display toggle away. */
export const quietFields = ["team", "start", "created", "creator", "subscribers", "milestone", ...relationKeys]
/**
 * The views a list's tabs show: the first three and the one on screen, or the fourth. The rest are in
 * the sidebar and on the Views page.
 */
export const tabViews = (views: ReadonlyArray<SavedView>, active: string | null | undefined): ReadonlyArray<SavedView> =>
	views.length <= 4 ? views : [...views.slice(0, 3), views.slice(3).find((v) => v.id === active) ?? views[3]!]

/** What a list leaves to Display: a row reads priority, key, status, title, due date and assignee. */
export const listQuietFields = [...quietFields, "labels", "project", "cycle", "estimate"]

/** s, a, l and p change a field on the focused issue, or on every selected one. */
export const issueShortcuts: ReadonlyArray<FieldShortcut & { readonly label: string }> = [
	{ key: "s", field: "status", label: "Status" },
	{ key: "a", field: "assignee", label: "Assignee" },
	{ key: "l", field: "labels", label: "Labels" },
	{ key: "p", field: "priority", label: "Priority" },
	{ key: "e", field: "estimate", label: "Estimate" },
]

/** The person using the app. With sign-in, this comes from the session. */
export const me = { id: "kwame", name: "Kwame Asare", meta: "Web team" } as const

/** A git branch for the issue: "kwame/web-12-export-invoices-as-csv". */
export const branchName = (key: string, title: string, person: string) => {
	const words = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "")
	const cut = words.length <= 40 ? words : words.slice(0, 40).replace(/-[^-]*$/u, "")
	return `${person.toLowerCase().split(" ")[0]}/${key.toLowerCase()}${cut === "" ? "" : `-${cut}`}`
}

/** What an issue's header copies: its address, its ID and a branch for it, each with a web shortcut. */
export const issueCopyActions = (issue: { readonly id: string; readonly title: string }, link: string): ReadonlyArray<CopyAction> => [
	{ id: "link", label: "Copy link", value: link, icon: "link", keys: { key: ",", mod: true, shift: true } },
	{ id: "id", label: "Copy ID", value: issue.id, icon: "tag", keys: { key: ".", mod: true } },
	{ id: "branch", label: "Copy branch name", value: branchName(issue.id, issue.title, me.name), icon: "branch", keys: { key: ".", mod: true, shift: true } },
]

/** The toast for one of `issueCopyActions` once it copied. */
export const copiedTitle = (id: string) => (id === "link" ? "Copied link" : id === "id" ? "Copied ID" : id === "branch" ? "Copied branch name" : "Copied")

/** Everyone who can be assigned or mentioned, as actors. */
export const members: ReadonlyArray<Actor> = people.map((p) => ({ id: p.id, name: p.name, kind: "person" as const }))
export const meActor: Actor = { id: me.id, name: me.name, kind: "person" }

/** An issue key's team: WEB-42 is the Web team's. */
export const teamOfKey = (id: string) => teams.find((t) => id.toUpperCase().startsWith(`${t.key}-`))

/** A state's ring, for rows outside the record views (sub-issues, triage, inbox). */
export const statusGlyph = (states: ReadonlyArray<WorkflowState>, status: Value | undefined) =>
	stateOf(states, status) === undefined ? undefined : stateOptions(states).find((o) => o.value === status)?.glyph

let lastStart: { readonly parent: Item; readonly fields: ReadonlyArray<Property>; readonly start: SubIssueStart } | undefined

export interface SubIssueStart {
	/** the card's chips: status (no triage: that's for work from outside), priority, assignee */
	readonly fields: ReadonlyArray<Property>
	/** where they start, and what the new issue takes from its parent: team, cycle, project, milestone */
	readonly values: Readonly<Record<string, string | null>>
}

/** How a sub-issue starts: the workflow's first unstarted status, the parent's priority, assignee and place. Kept while nothing changes, so typing doesn't redraw the card's chips. */
export const subIssueStart = (parent: Item, fields: ReadonlyArray<Property>, states: ReadonlyArray<WorkflowState>): SubIssueStart => {
	if (lastStart !== undefined && lastStart.parent === parent && lastStart.fields === fields) return lastStart.start
	const chips = ["status", "priority", "assignee"].flatMap((key): ReadonlyArray<Property> => {
		const field = fields.find((f) => f.key === key)
		if (field === undefined) return []
		return key === "status" ? [{ ...field, options: (field.options ?? []).filter((o) => categoryOf(states, o.value) !== "triage") }] : [field]
	})
	const one = (key: string) => {
		const value = parent.values[key]
		return typeof value === "string" ? value : null
	}
	const status = chips.find((f) => f.key === "status")?.options?.find((o) => categoryOf(states, o.value) === "unstarted")?.value ?? null
	const start = { fields: chips, values: { status, priority: one("priority"), assignee: one("assignee"), team: one("team"), cycle: one("cycle"), project: one("project"), milestone: one("milestone"), parent: parent.id } }
	lastStart = { parent, fields, start }
	return start
}
