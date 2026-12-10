import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { Comments, CommentThread } from "../../../../src/Comments.ts"
import { toggleReaction } from "../../../../src/Reactions.ts"
import { sx } from "../../../../src/Sx.ts"
import { ada, ben, members, mira, now, scout } from "../_shared/team.ts"

// An issue's discussion. A pretend server answers after a moment: it refuses a comment that
// contains "password", and mentioning @Scout makes the agent reply while it works.

const styles = stylex.create({ frame: { inlineSize: "min(100%, 36rem)" } })

const threads: ReadonlyArray<CommentThread> = [
	{
		id: "t1",
		comments: [
			{
				id: "c1",
				actor: ben,
				body: "Card retries fail with **declined** since the 5 PM deploy. Logs point at the idempotency key.",
				at: "2026-12-01T09:12:00Z",
				reactions: [{ emoji: "👀", count: 2, mine: false, names: ["Mira Patel", "Scout"] }],
			},
			{
				id: "c2",
				actor: ada,
				body: "Confirmed on staging. @Ben Okafor can you roll back while we look?",
				at: "2026-12-01T09:40:00Z",
				mine: true,
				edited: true,
			},
			{ id: "c3", actor: mira, body: "Rolling back now. I'll post when it's done.", at: "2026-12-01T09:44:00Z" },
		],
	},
	{
		id: "t2",
		resolved: true,
		comments: [{ id: "c4", actor: ada, body: "Is this a duplicate of PAY-398?", at: "2026-11-30T16:00:00Z", mine: true }],
	},
]

const Post = Schema.Struct({ request: Schema.String, thread: Schema.NullOr(Schema.String), body: Schema.String, mentions: Schema.Array(Schema.String) })

const Message = UiSchema.TaggedEnum({
	RequestedPost: { post: Post },
	SucceededPost: { post: Post },
	RequestedEdit: { request: Schema.String, comment: Schema.String, body: Schema.String },
	RequestedDelete: { request: Schema.String, comment: Schema.String },
	SucceededChange: { request: Schema.String, comment: Schema.String, body: Schema.NullOr(Schema.String) },
	RequestedResolve: { thread: Schema.String, resolved: Schema.Boolean },
	RequestedReaction: { comment: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	RequestedStop: { comment: Schema.String },
	FinishedReply: { thread: Schema.String },
})

// stand-ins for the server: each waits, then answers
const SendPost = Command.make("SendPost", { args: { post: Post } }, ({ post }) =>
	Effect.sleep("600 millis").pipe(Effect.as(Message.SucceededPost({ post }))),
)
const SendChange = Command.make(
	"SendChange",
	{ args: { request: Schema.String, comment: Schema.String, body: Schema.NullOr(Schema.String) } },
	(change) => Effect.sleep("500 millis").pipe(Effect.as(Message.SucceededChange(change))),
)
const AgentWorks = Command.make("AgentWorks", { args: { thread: Schema.String } }, ({ thread }) =>
	Effect.sleep("2500 millis").pipe(Effect.as(Message.FinishedReply({ thread }))),
)

const mapComments = (threads: ReadonlyArray<CommentThread>, f: (c: CommentThread["comments"][number]) => CommentThread["comments"][number] | null) =>
	threads.map((t) => ({ ...t, comments: t.comments.flatMap((c) => f(c) ?? []) }))

export const IssueComments = Html.component({
	name: "IssueComments",
	model: Schema.Struct({ threads: Schema.Array(CommentThread), outcomes: Schema.Array(Outcome), seq: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ threads, outcomes: [], seq: 10 }),
	update: {
		RequestedPost: ($, { post }) => $.run(SendPost.make({ post })),
		SucceededPost: ($, { post }) => {
			const { request, thread, body, mentions } = post
			if (body.toLowerCase().includes("password")) {
				return $.evolve({ outcomes: (o) => [...o.slice(-20), { _tag: "Refused" as const, request, reason: "Comments can't hold passwords. Put it in the vault and link it." }] })
			}
			const id = `c${$.model.seq}`
			const target = thread ?? `t${$.model.seq}`
			const comment = { id, actor: ada, body, at: now, mine: true }
			const working = mentions.includes(scout.id)
			const reply = { id: `c${$.model.seq + 1}`, actor: scout, onBehalfOf: ada, body: "Reading the payment logs since 5 PM…", at: now, streaming: true }
			const next = $.evolve({
				seq: (s) => s + 2,
				outcomes: (o) => [...o.slice(-20), { _tag: "Accepted" as const, request }],
				threads: (all) =>
					thread === null
						? [...all, { id: target, comments: working ? [comment, reply] : [comment] }]
						: all.map((t) => (t.id === thread ? { ...t, comments: [...t.comments, comment, ...(working ? [reply] : [])] } : t)),
			})
			return working ? next.run(AgentWorks.make({ thread: target })) : next
		},
		RequestedEdit: ($, change) => $.run(SendChange.make(change)),
		RequestedDelete: ($, { request, comment }) => $.run(SendChange.make({ request, comment, body: null })),
		SucceededChange: ($, { request, comment, body }) =>
			$.evolve({
				outcomes: (o) => [...o.slice(-20), { _tag: "Accepted" as const, request }],
				threads: (all) => mapComments(all, (c) => (c.id !== comment ? c : body === null ? null : { ...c, body, edited: true })),
			}),
		RequestedResolve: ($, { thread, resolved }) => $.evolve({ threads: (all) => all.map((t) => (t.id === thread ? { ...t, resolved } : t)) }),
		// reactions change at once; a real app sends them and corrects the count if the server disagrees
		RequestedReaction: ($, { comment, emoji, on }) =>
			$.evolve({ threads: (all) => mapComments(all, (c) => (c.id !== comment ? c : { ...c, reactions: toggleReaction(c.reactions ?? [], emoji, on, ada.name) })) }),
		RequestedStop: ($, { comment }) =>
			$.evolve({ threads: (all) => mapComments(all, (c) => (c.id !== comment ? c : { ...c, streaming: false, body: `${c.body}\n\n*Stopped by Ada.*` })) }),
		FinishedReply: ($, { thread }) =>
			$.evolve({
				threads: (all) =>
					all.map((t) =>
						t.id !== thread
							? t
							: {
									...t,
									comments: t.comments.map((c) =>
										c.streaming === true ? { ...c, streaming: false, body: "Found it: the retry reuses the first attempt's key, so the bank declines it as a duplicate. Fix is on `pay/retry-key`." } : c,
									),
								},
					),
			}),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			Comments(h, {
				props: {
					label: "Comments on PAY-412",
					agentId: "comments-demo",
					threads: model.threads,
					me: ada,
					mentionables: members,
					outcomes: model.outcomes,
					now,
				},
				onEmit: {
					RequestedPost: (post) => Message.RequestedPost({ post }),
					RequestedEdit: (change) => Message.RequestedEdit(change),
					RequestedDelete: (change) => Message.RequestedDelete(change),
					RequestedResolve: (e) => Message.RequestedResolve(e),
					RequestedReaction: (e) => Message.RequestedReaction(e),
					RequestedStop: (e) => Message.RequestedStop(e),
					RequestedAction: () => undefined,
				},
			}),
		),
})

export const example = { title: "An issue discussion" }
