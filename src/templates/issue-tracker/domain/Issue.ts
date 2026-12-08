import { Query } from "effect/ui"
import { RecordLink } from "../../../RecordLinks.core.ts"
import { Schema } from "effect"
import { PullRequestCheck } from "../../../domain/Checks.ts"
import type { Actor } from "../../../domain/Actor.ts"
import { Item, SavedView, Value, View, type FieldShortcut, type Property, type PropertyOption } from "../../../domain/Record.ts"
import { ActivityEntry } from "../../../domain/Activity.ts"
import { Block } from "../../../Blocks.ts"
import { CommentThread } from "../../../domain/Comment.ts"
import { Citation } from "../../../domain/Citation.ts"
import { type SlaClock, slaDue, type SlaLength, slaLeft, slaSpan, slaStage, slaTone } from "../../../domain/Sla.ts"
import { cycleName, people, teams, type Workspace } from "./Workspace.ts"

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
export const NewIssue = /* @__PURE__ */ Schema.Struct({ title: Schema.String, values: Schema.Record(Schema.String, Value), description: Schema.optional(Schema.String) })
export type NewIssue = typeof NewIssue.Type

/** One field change on one issue. */
export const IssueEdit = /* @__PURE__ */ Schema.Struct({ id: Schema.String, key: Schema.String, value: Value })
export type IssueEdit = typeof IssueEdit.Type

/** A saved view to store: a new one (id null) or a change to an existing one. */
export const ViewDraft = /* @__PURE__ */ Schema.Struct({ id: Schema.NullOr(Schema.String), label: Schema.String, view: View })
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
/** Every query of saved views carries this tag. */
export const ViewsTag = Query.Tag("issue-tracker/views")

export { SavedView }

// --- fields ---------------------------------------------------------------------------------------

const ring = (value: string, label: string, color: string, progress: number, extra: { readonly dashed?: boolean; readonly mark?: "check" | "cross" | "arrow" } = {}): PropertyOption =>
	({ value, label, glyph: { _tag: "Ring", color, progress, label, ...extra } })

/** The workflow, in order. Triage comes first: new requests wait there until someone accepts them. */
export const statusOptions: ReadonlyArray<PropertyOption> = [
	ring("triage", "Triage", "#f97316", 0, { dashed: true, mark: "arrow" }),
	ring("backlog", "Backlog", "#a1a1aa", 0, { dashed: true }),
	ring("todo", "Todo", "#a1a1aa", 0),
	ring("started", "In Progress", "#eab308", 0.5),
	ring("review", "In Review", "#22c55e", 0.75),
	ring("done", "Done", "#6366f1", 1, { mark: "check" }),
	ring("canceled", "Canceled", "#a1a1aa", 1, { mark: "cross" }),
]

export const priorityOptions: ReadonlyArray<PropertyOption> = [
	{ value: "urgent", label: "Urgent", glyph: { _tag: "Bars", level: 3, alert: true, label: "Urgent" } },
	{ value: "high", label: "High", glyph: { _tag: "Bars", level: 3, label: "High" } },
	{ value: "medium", label: "Medium", glyph: { _tag: "Bars", level: 2, label: "Medium" } },
	{ value: "low", label: "Low", glyph: { _tag: "Bars", level: 1, label: "Low" } },
]

export const labelOptions: ReadonlyArray<PropertyOption> = [
	{ value: "bug", label: "Bug", tone: "red" },
	{ value: "feature", label: "Feature", tone: "indigo" },
	{ value: "improvement", label: "Improvement", tone: "blue" },
	{ value: "design", label: "Design", tone: "purple" },
	{ value: "performance", label: "Performance", tone: "orange" },
	{ value: "security", label: "Security", tone: "yellow" },
	{ value: "customer", label: "Customer", tone: "green" },
	{ value: "docs", label: "Docs", tone: "gray" },
]

/** Points, on the usual doubling scale. */
export const estimateOptions: ReadonlyArray<PropertyOption> = [1, 2, 3, 5, 8].map((n) => ({
	value: String(n), label: String(n), glyph: { _tag: "Text", text: "◮" },
}))

export const personOptions: ReadonlyArray<PropertyOption> = people.map((p) => ({
	value: p.id, label: p.name, glyph: { _tag: "Person", id: p.id, name: p.name, agent: false },
}))

export const teamOptions: ReadonlyArray<PropertyOption> = teams.map((t) => ({ value: t.id, label: t.name, glyph: { _tag: "Swatch", color: t.color } }))

/** The relation fields: the kit edits them as searchable pickers of other issues. */
export const relationKeys = ["parent", "blocks", "blockedBy", "duplicateOf", "related"] as const
export type RelationKey = (typeof relationKeys)[number]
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
		{ key: "status", label: "Status", kind: "select", options: statusOptions },
		{ key: "priority", label: "Priority", kind: "select", options: priorityOptions, empty: "No priority", emptyAs: "dash" },
		{ key: "assignee", label: "Assignee", kind: "person", empty: "Unassigned", emptyAs: "ring", options: personOptions },
		{ key: "estimate", label: "Estimate", kind: "select", options: estimateOptions, empty: "No estimate" },
		{ key: "labels", label: "Labels", kind: "multiSelect", options: labelOptions, empty: "No labels" },
		{ key: "cycle", label: "Cycle", kind: "select", empty: "No cycle", options: workspace.cycles.map((c) => ({
			value: c.id, label: cycleName(c), glyph: { _tag: "Ring", color: "#6366f1", progress: 0.5, label: cycleName(c) },
		})) },
		{ key: "project", label: "Project", kind: "select", empty: "No project", options: workspace.projects.map((p) => ({
			value: p.id, label: p.name, glyph: { _tag: "Swatch", color: p.color },
		})) },
		{ key: "milestone", label: "Milestone", kind: "select", empty: "No milestone", options: workspace.projects.flatMap((p) => p.milestones.map((m) => ({
			value: m.id, label: m.name, glyph: { _tag: "Text", text: "◇" },
		}))) },
		{ key: "team", label: "Team", kind: "select", options: teamOptions },
		{ key: "due", label: "Due date", kind: "date" },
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

// --- SLA: urgent and high issues must be done in time ---------------------------------------------

/** How long each priority gives; the others have no SLA. Your workspace's team settings own these. */
export const slaRules: Readonly<Partial<Record<string, SlaLength>>> = {
	urgent: { amount: 24, unit: "hours" },
	high: { amount: 3, unit: "businessDays" },
}

/**
 * The SLA values an issue gets for its priority, its clock started at `start`: `sla` names the issue
 * for the SLA field's option, `slaStart` and `slaDue` are the clock. A priority without a rule clears them.
 */
export const slaValues = (id: string, priority: Value, start: string): Readonly<Record<string, Value>> => {
	const rule = typeof priority === "string" ? slaRules[priority] : undefined
	return rule === undefined ? { sla: null, slaStart: null, slaDue: null } : { sla: id, slaStart: start, slaDue: slaDue(start, rule) }
}

/** An issue's SLA clock, stopped when it's done; none when it has no rule, or was canceled. */
export const slaOf = (issue: Item): SlaClock | null => {
	const { slaStart: start, slaDue: due, completedAt, status } = issue.values
	if (typeof start !== "string" || typeof due !== "string" || status === "canceled" || status === "duplicate") return null
	return { start, due, metAt: typeof completedAt === "string" ? completedAt : null }
}

/** The SLA's short text, as a list's chip shows it: "3h 05m", "−12m", "Met", "Missed". */
export const slaChip = (clock: SlaClock, now: string) => {
	const stage = slaStage(clock, now)
	return stage === "met" ? "Met" : stage === "missed" ? "Missed" : `${stage === "breached" ? "−" : ""}${slaSpan(slaLeft(clock, now))}`
}

let slaCache: { readonly fields: ReadonlyArray<Property>; readonly now: string; readonly out: ReadonlyArray<Property> } | undefined

/** The fields with the SLA as a read-only chip, toned by how close each issue's clock is at `now`. */
export const withSla = (fields: ReadonlyArray<Property>, issues: ReadonlyArray<Item>, now: string): ReadonlyArray<Property> => {
	if (slaCache !== undefined && slaCache.fields === fields && slaCache.now === now) return slaCache.out
	const options = issues.flatMap((issue): ReadonlyArray<PropertyOption> => {
		const clock = slaOf(issue)
		return clock === null ? [] : [{ value: issue.id, label: slaChip(clock, now), tone: slaTone[slaStage(clock, now)] }]
	})
	const out = [...fields, { key: "sla", label: "SLA", kind: "select" as const, options, empty: "No SLA", emptyAs: "blank" as const, readOnly: "Set by the SLA rule for its priority" }]
	slaCache = { fields, now, out }
	return out
}

/** The fields an issue's page shows, in order: the ones it always has, then the ones it uses. */
export const issuePanel = (issue: Item) => [
	"status", "priority", "assignee", "estimate", "labels", "cycle", "project", ...(issue.values["project"] == null ? [] : ["milestone"]), "due", ...(slaOf(issue) === null ? [] : ["sla"]),
	...relationKeys.filter((key) => { const v = issue.values[key]; return Array.isArray(v) ? v.length > 0 : v != null }),
	"team", "created",
]

/** The fields a list or board shows by default; the rest are a Display toggle away. */
export const quietFields = ["team", "start", "created", "creator", "subscribers", "milestone", ...relationKeys]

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

/** Everyone who can be assigned or mentioned, as actors. */
export const members: ReadonlyArray<Actor> = people.map((p) => ({ id: p.id, name: p.name, kind: "person" as const }))
export const meActor: Actor = { id: me.id, name: me.name, kind: "person" }

/** An issue key's team: WEB-42 is the Web team's. */
export const teamOfKey = (id: string) => teams.find((t) => id.toUpperCase().startsWith(`${t.key}-`))

/** A status's ring, for rows outside the record views (sub-issues, triage, inbox). */
export const statusGlyph = (status: Value | undefined) => statusOptions.find((o) => o.value === status)?.glyph
