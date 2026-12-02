import { Clock, Context, Effect, Layer, Ref } from "effect"
import type { Item, SavedView, Value } from "../../../domain/Record.ts"
import type { ActivityEntry, ActivityValue } from "../../../kit/Activity.ts"
import { type Block, fromMarkdown } from "../../../kit/Blocks.ts"
import type { Comment, CommentThread } from "../../../kit/Comments.ts"
import { roundTrip, sampleTime } from "../../shared/sample.ts"
import {
	type IssueDetail,
	type IssueEdit,
	issueFields,
	IssueNotFound,
	IssueRefused,
	meActor,
	type NewComment,
	type NewIssue,
	type ViewDraft,
} from "../domain/Issue.ts"
import { seedActivity, seedDescriptions, seedIssues, seedThreads, seedViews } from "./seed.ts"

// Every read and write the issue tracker makes goes through this service. Queries and Commands
// capture it; no page or component names it. To use your backend, implement `Issues` (over HTTP, a
// sync engine, a database client) and point `IssuesLive` at your Layer. The backend knows who is
// signed in, so writes don't say who made them; the sample service writes as `meActor`.

export class Issues extends Context.Service<Issues, {
	readonly list: Effect.Effect<ReadonlyArray<Item>>
	readonly get: (id: string) => Effect.Effect<IssueDetail, IssueNotFound>
	readonly create: (issue: NewIssue) => Effect.Effect<Item, IssueRefused>
	readonly update: (edit: IssueEdit) => Effect.Effect<Item, IssueRefused | IssueNotFound>
	/** replaces the issue's description */
	readonly describe: (id: string, blocks: ReadonlyArray<Block>) => Effect.Effect<void, IssueNotFound>
	/** saves the description as the person leaves: it can't wait for an answer, so a real service sends it with `keepalive` */
	readonly keepDescription: (id: string, blocks: ReadonlyArray<Block>) => Effect.Effect<void>
	readonly comment: (comment: NewComment) => Effect.Effect<Comment, IssueRefused | IssueNotFound>
	readonly editComment: (issue: string, comment: string, body: string) => Effect.Effect<void, IssueRefused | IssueNotFound>
	readonly deleteComment: (issue: string, comment: string) => Effect.Effect<void, IssueNotFound>
	readonly views: Effect.Effect<ReadonlyArray<SavedView>>
	readonly saveView: (draft: ViewDraft) => Effect.Effect<SavedView>
	readonly deleteView: (id: string) => Effect.Effect<void>
}>()("issue-tracker/Issues") {
	/**
	 * An in-memory workspace with sample issues and a short delay on every call. It enforces one
	 * rule, as a backend would: an issue can't be Done without an estimate.
	 */
	static readonly sample = Layer.effect(Issues, Effect.gen(function* () {
		const time = yield* sampleTime
		const issues = yield* Ref.make(seedIssues(time))
		const descriptions = yield* Ref.make<Readonly<Record<string, ReadonlyArray<Block>>>>(seedDescriptions)
		const threads = yield* Ref.make(seedThreads(time))
		const activity = yield* Ref.make(seedActivity(time))
		const views = yield* Ref.make(seedViews)
		const next = yield* Ref.make(43)
		const ids = yield* Ref.make(0)
		const now = Effect.map(Clock.currentTimeMillis, (ms) => new Date(ms).toISOString())
		const freshId = (prefix: string) => Effect.map(Ref.updateAndGet(ids, (n) => n + 1), (n) => `${prefix}-${n}`)
		const find = (id: string) => Effect.flatMap(Ref.get(issues), (all) => {
			const issue = all.find((i) => i.id === id)
			return issue === undefined ? Effect.fail(new IssueNotFound({ id })) : Effect.succeed(issue)
		})
		const record = (issue: string, entry: Omit<ActivityEntry, "id" | "actor" | "at">) => Effect.gen(function* () {
			const id = yield* freshId("activity")
			const at = yield* now
			yield* Ref.update(activity, (all) => ({ ...all, [issue]: [...(all[issue] ?? []), { id, actor: meActor, at, ...entry }] }))
		})
		const changeThreads = (issue: string, change: (threads: ReadonlyArray<CommentThread>) => ReadonlyArray<CommentThread>) =>
			Ref.update(threads, (all) => ({ ...all, [issue]: change(all[issue] ?? []) }))
		return Issues.of({
			list: roundTrip(Ref.get(issues)),
			get: (id) => roundTrip(Effect.gen(function* () {
				const issue = yield* find(id)
				return {
					issue,
					description: (yield* Ref.get(descriptions))[id] ?? [],
					threads: (yield* Ref.get(threads))[id] ?? [],
					activity: (yield* Ref.get(activity))[id] ?? [],
				}
			})),
			create: ({ title, values, description }) => roundTrip(Effect.gen(function* () {
				const trimmed = title.trim()
				if (trimmed === "") return yield* new IssueRefused({ reason: "An issue needs a title." })
				const id = String(yield* Ref.getAndUpdate(next, (n) => n + 1))
				const issue: Item = { id, prefix: `ENG-${id}`, title: trimmed, values: { status: "planned", priority: "normal", assignee: null, ...values } }
				yield* Ref.update(issues, (all) => [issue, ...all])
				if (description !== undefined && description.trim() !== "") {
					let n = 0
					const blocks = fromMarkdown(description.trim(), () => `eng-${id}-b${n++}`)
					yield* Ref.update(descriptions, (all) => ({ ...all, [id]: blocks }))
				}
				yield* record(id, { action: "created the issue" })
				return issue
			})),
			update: ({ id, key, value }) => roundTrip(Effect.gen(function* () {
				const issue = yield* find(id)
				if (key === "status" && value === "done" && typeof issue.values["estimate"] !== "number") {
					return yield* new IssueRefused({ reason: `Estimate ${issue.prefix ?? issue.title} before marking it Done.` })
				}
				if (key === "title" && String(value ?? "").trim() === "") return yield* new IssueRefused({ reason: "An issue needs a title." })
				const changed: Item = key === "title"
					? { ...issue, title: String(value ?? "").trim() }
					: { ...issue, values: { ...issue.values, [key]: value } }
				yield* Ref.update(issues, (all) => all.map((i) => (i.id === id ? changed : i)))
				const before = key === "title" ? issue.title : (issue.values[key] ?? null)
				yield* record(id, changeEntry(key, before, value))
				return changed
			})),
			describe: (id, blocks) => roundTrip(Effect.gen(function* () {
				yield* find(id)
				yield* Ref.update(descriptions, (all) => ({ ...all, [id]: blocks }))
			})),
			// no round trip: the page that sends it may be gone before an answer would come
			keepDescription: (id, blocks) => Effect.ignore(Effect.gen(function* () {
				yield* find(id)
				yield* Ref.update(descriptions, (all) => ({ ...all, [id]: blocks }))
			})),
			comment: ({ issue, thread, body }) => roundTrip(Effect.gen(function* () {
				yield* find(issue)
				if (body.trim() === "") return yield* new IssueRefused({ reason: "Write something before you post." })
				const comment: Comment = { id: yield* freshId("comment"), actor: meActor, at: yield* now, body: body.trim(), mine: true }
				const threadId = thread ?? (yield* freshId("thread"))
				yield* changeThreads(issue, (all) => thread === null
					? [...all, { id: threadId, comments: [comment] }]
					: all.map((t) => (t.id === thread ? { ...t, comments: [...t.comments, comment] } : t)))
				return comment
			})),
			editComment: (issue, comment, body) => roundTrip(Effect.gen(function* () {
				yield* find(issue)
				if (body.trim() === "") return yield* new IssueRefused({ reason: "A comment can’t be empty. Delete it instead." })
				yield* changeThreads(issue, (all) => all.map((t) => ({
					...t, comments: t.comments.map((c) => (c.id === comment ? { ...c, body: body.trim(), edited: true } : c)),
				})))
			})),
			deleteComment: (issue, comment) => roundTrip(Effect.gen(function* () {
				yield* find(issue)
				yield* changeThreads(issue, (all) => all
					.map((t) => ({ ...t, comments: t.comments.filter((c) => c.id !== comment) }))
					.filter((t) => t.comments.length > 0))
			})),
			views: roundTrip(Ref.get(views)),
			saveView: ({ id, label, view }) => roundTrip(Effect.gen(function* () {
				const all = yield* Ref.get(views)
				const existing = id === null ? undefined : all.find((v) => v.id === id)
				if (existing !== undefined) {
					const saved = { ...existing, label: label.trim() || existing.label, view }
					yield* Ref.set(views, all.map((v) => (v.id === existing.id ? saved : v)))
					return saved
				}
				const slug = label.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || "view"
				const fresh = { id: all.some((v) => v.id === slug) ? `${slug}-${all.length + 1}` : slug, label, view }
				yield* Ref.set(views, [...all, fresh])
				return fresh
			})),
			deleteView: (id) => roundTrip(Ref.update(views, (all) => all.filter((v) => v.id !== id))),
		})
	}))
}

/** One field's value as the activity feed shows it: the choice's label and glyph, or the value. */
const shown = (key: string, value: Value): ActivityValue | null => {
	if (value === null || value === "") return null
	const field = issueFields.find((f) => f.key === key)
	const option = field?.options?.find((o) => o.value === value)
	if (option !== undefined) return option.glyph === undefined ? { label: option.label } : { label: option.label, glyph: option.glyph }
	return { label: Array.isArray(value) ? value.join(", ") : String(value) }
}

const changeEntry = (key: string, before: Value, after: Value): Omit<ActivityEntry, "id" | "actor" | "at"> => {
	const label = key === "title" ? "title" : (issueFields.find((f) => f.key === key)?.label ?? key).toLowerCase()
	if (key === "assignee") return after === null ? { action: "removed the assignee", from: shown(key, before) } : { action: "assigned", to: shown(key, after) }
	return { action: `changed the ${label}`, from: shown(key, before), to: shown(key, after) }
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const IssuesLive = Issues.sample
