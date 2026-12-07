import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Comments, CommentThread } from "../../../../src/Comments.ts"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { sx } from "../../../../src/Sx.ts"
import { ada, ben, members, mira, now } from "../_shared/team.ts"
import { only } from "../../../../src/Emit.ts"

// A page's side panel: each discussion quotes the sentence it's about. Resolve one to tuck it away;
// "Show 1 resolved" brings resolved ones back to reopen. A new discussion starts from a selection in
// the page: `quote` shows it above the box, and the box goes once the discussion is posted.

const styles = stylex.create({ panel: { inlineSize: "min(100%, 24rem)" } })

const threads: ReadonlyArray<CommentThread> = [
	{
		id: "q1",
		quote: "Retries reuse the first attempt's idempotency key.",
		comments: [
			{ id: "q1a", actor: mira, body: "Should the key include the attempt number, or a fresh UUID?", at: "2026-12-01T10:12:00Z" },
			{ id: "q1b", actor: ben, body: "Attempt number. Support can then match retries to the first charge.", at: "2026-12-01T10:30:00Z" },
		],
	},
	{
		id: "q2",
		quote: "Roll out to 10% of EU workspaces first.",
		comments: [{ id: "q2a", actor: ada, body: "10% feels slow. Can we start at 25%?", at: "2026-12-01T11:02:00Z", mine: true }],
	},
	{
		id: "q3",
		quote: "Owner: Payments",
		resolved: true,
		comments: [{ id: "q3a", actor: ben, body: "Payments confirmed in standup.", at: "2026-11-30T09:20:00Z" }],
	},
]

const Message = UiSchema.TaggedEnum({
	RequestedResolve: { thread: Schema.String, resolved: Schema.Boolean },
	RequestedPost: { request: Schema.String, thread: Schema.NullOr(Schema.String), body: Schema.String },
})

export const DiscussionPanel = Html.component({
	name: "DiscussionPanel",
	model: Schema.Struct({
		threads: Schema.Array(CommentThread),
		/** the text selected in the page, waiting for a first comment */
		selection: Schema.NullOr(Schema.String),
		outcomes: Schema.Array(Outcome),
	}),
	message: Message,
}).make({
	init: () => ({ threads, selection: "Ship behind the payments-v2 flag.", outcomes: [] }),
	update: {
		RequestedResolve: ($, { thread, resolved }) => $.evolve({ threads: (all) => all.map((t) => (t.id === thread ? { ...t, resolved } : t)) }),
		RequestedPost: ($, { request, thread, body }) => {
			const comment = { id: request, actor: ada, body, at: now, mine: true }
			return $.evolve({
				outcomes: (o) => [...o, { _tag: "Accepted" as const, request }],
				selection: () => (thread === null ? null : $.model.selection),
				threads: (all) =>
					thread === null
						? [...all, { id: request, ...($.model.selection === null ? {} : { quote: $.model.selection }), comments: [comment] }]
						: all.map((t) => (t.id === thread ? { ...t, comments: [...t.comments, comment] } : t)),
			})
		},
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.panel)).children(
			Comments(h, {
				props: {
					label: "Discussions on this page",
					agentId: "comments-inline",
					threads: model.threads,
					me: ada,
					mentionables: members,
					newThread: model.selection !== null,
					...(model.selection === null ? {} : { quote: model.selection }),
					outcomes: model.outcomes,
					can: ["comment", "resolve"],
					empty: "Select text in the page and choose Comment to start one.",
					now,
				},
				onEmit: only({
					RequestedResolve: (e) => Message.RequestedResolve(e),
					RequestedPost: ({ request, thread, body }) => Message.RequestedPost({ request, thread, body }),
				}),
			}),
		),
})

export const example = {
	title: "Discussions on a page",
	description: "Each thread quotes the text it's about, and so does the box for a new one; resolving tucks a thread under \"Show 1 resolved\".",
	order: 1,
}
