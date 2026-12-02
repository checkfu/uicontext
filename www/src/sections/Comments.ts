import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Schema } from "effect"
import type { Actor } from "../../../src/domain/Actor.ts"
import { Outcome } from "../../../src/domain/Outcome.ts"
import { Comments, CommentThread } from "../../../src/kit/Comments.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// K-COMMENTS: a discussion on an issue, a quoted inline discussion, and a resolved one. A pretend
// server posts after a moment and refuses a comment containing "secret"; mentioning Scout makes the
// agent reply, streaming, until it finishes or is stopped.

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const alan: Actor = { id: "alan", name: "Alan Turing", kind: "person" }
const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }

const threads: ReadonlyArray<CommentThread> = [
	{
		id: "t1",
		comments: [
			{
				id: "c1",
				actor: alan,
				body: "Exports over 1,000 rows lose the last one. **Paging** is off by one, I think.",
				at: "2026-11-29T09:10:00Z",
			},
			{
				id: "c2",
				actor: ada,
				body: "Confirmed with a 1,001-row view. @Alan Turing can you take it?",
				at: "2026-11-29T09:40:00Z",
				mine: true,
				edited: true,
			},
		],
	},
	{
		id: "t2",
		quote: "the writer is fine",
		comments: [
			{ id: "c3", actor: alan, body: "Are we sure? CSV escaping changed last week.", at: "2026-11-29T10:05:00Z" },
		],
	},
	{
		id: "t3",
		resolved: true,
		comments: [{ id: "c4", actor: ada, body: "Is this a duplicate of ENG-2?", at: "2026-11-28T16:00:00Z", mine: true }],
	},
]

const Message = UiSchema.TaggedEnum({
	RequestedPostSection: {
		request: Schema.String,
		thread: Schema.NullOr(Schema.String),
		body: Schema.String,
		mentions: Schema.Array(Schema.String),
	},
	CompletedPost: {
		request: Schema.String,
		thread: Schema.NullOr(Schema.String),
		body: Schema.String,
		mentions: Schema.Array(Schema.String),
	},
	CompletedAgentReply: { thread: Schema.String },
	RequestedEditSection: { comment: Schema.String, body: Schema.String },
	RequestedDeleteSection: { comment: Schema.String },
	RequestedResolveSection: { thread: Schema.String, resolved: Schema.Boolean },
	RequestedStopSection: { comment: Schema.String },
})

const Post = Command.make(
	"PostComment",
	{
		args: {
			request: Schema.String,
			thread: Schema.NullOr(Schema.String),
			body: Schema.String,
			mentions: Schema.Array(Schema.String),
		},
	},
	(args) => Effect.sleep("500 millis").pipe(Effect.as(Message.CompletedPost(args))),
)
const AgentReply = Command.make("AgentReply", { args: { thread: Schema.String } }, (args) =>
	Effect.sleep("2500 millis").pipe(Effect.as(Message.CompletedAgentReply(args))),
)

export const CommentsSection = Html.component({
	name: "CommentsSection",
	model: Schema.Struct({
		threads: Schema.Array(CommentThread),
		outcomes: Schema.Array(Outcome),
		seq: Schema.Number,
	}),
	message: Message,
}).make({
	init: () => ({ threads, outcomes: [], seq: 10 }),
	update: {
		RequestedPostSection: ($, args) => $.run(Post.make(args)),
		CompletedPost: ($, { request, thread, body, mentions }) => {
			if (body.toLowerCase().includes("secret")) {
				return $.evolve({
					outcomes: (o) => [...o.slice(-20), { _tag: "Refused" as const, request, reason: "Comments can't contain secrets; use the vault." }],
				})
			}
			const id = `c${$.model.seq}`
			const comment = { id, actor: ada, body, at: "2026-11-29T11:59:00Z", mine: true }
			const target = thread ?? `t${$.model.seq}`
			const reply = mentions.includes("scout")
			const next = $.evolve({
				seq: (s) => s + 2,
				outcomes: (o) => [...o.slice(-20), { _tag: "Accepted" as const, request }],
				threads: (all) => {
					const withComment =
						thread === null
							? [...all, { id: target, comments: [comment] }]
							: all.map((t) => (t.id === thread ? { ...t, comments: [...t.comments, comment] } : t))
					return reply
						? withComment.map((t) =>
								t.id === target
									? {
											...t,
											comments: [
												...t.comments,
												{
													id: `c${$.model.seq + 1}`,
													actor: scout,
													onBehalfOf: ada,
													body: "Looking at the paging code in `export/rows.ts`…",
													at: "2026-11-29T11:59:30Z",
													streaming: true,
												},
											],
										}
									: t,
							)
						: withComment
				},
			})
			return reply ? next.run(AgentReply.make({ thread: target })) : next
		},
		CompletedAgentReply: ($, { thread }) =>
			$.evolve({
				threads: (all) =>
					all.map((t) =>
						t.id === thread
							? {
									...t,
									comments: t.comments.map((c) =>
										c.streaming === true
											? {
													...c,
													streaming: false,
													body: "Found it: `limit` is applied before the last page is read. A fix is in ENG-12's branch.",
												}
											: c,
									),
								}
							: t,
					),
			}),
		RequestedEditSection: ($, { comment, body }) =>
			$.evolve({
				threads: (all) =>
					all.map((t) => ({
						...t,
						comments: t.comments.map((c) => (c.id === comment ? { ...c, body, edited: true } : c)),
					})),
			}),
		RequestedDeleteSection: ($, { comment }) =>
			$.evolve({ threads: (all) => all.map((t) => ({ ...t, comments: t.comments.filter((c) => c.id !== comment) })) }),
		RequestedResolveSection: ($, { thread, resolved }) =>
			$.evolve({ threads: (all) => all.map((t) => (t.id === thread ? { ...t, resolved } : t)) }),
		RequestedStopSection: ($, { comment }) =>
			$.evolve({
				threads: (all) =>
					all.map((t) => ({
						...t,
						comments: t.comments.map((c) =>
							c.id === comment ? { ...c, streaming: false, body: `${c.body}\n\n*Stopped by Ada.*` } : c,
						),
					})),
			}),
	},
	view: (h, model) =>
		Section(h, {
			title: "Comments",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					Comments(h, {
						props: {
							label: "Comments",
							agentId: "gallery-comments",
							threads: model.threads,
							me: ada,
							mentionables: [ada, alan, scout],
							outcomes: model.outcomes,
							now: "2026-11-29T12:00:00Z",
						},
						onEmit: {
							RequestedPost: (e) => Message.RequestedPostSection(e),
							RequestedEdit: ({ comment, body }) => Message.RequestedEditSection({ comment, body }),
							RequestedDelete: ({ comment }) => Message.RequestedDeleteSection({ comment }),
							RequestedResolve: (e) => Message.RequestedResolveSection(e),
							RequestedStop: (e) => Message.RequestedStopSection(e),
							RequestedReaction: () => undefined,
						},
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
