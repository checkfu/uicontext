import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { DiffSide } from "../../../../src/Diff.ts"
import { DiffReview, ReviewComment, type ReviewFile } from "../../../../src/DiffReview.ts"
import { sx } from "../../../../src/Sx.ts"

export const example = {
	title: "Send a review to the agent",
	description: "Hover a line (or Tab to one and use the arrows) and press + to write a comment. Comments stay drafts until Send to agent; then the agent answers each one.",
	stage: "fill",
}

const clientBefore = `import axios from "axios"

export async function getInvoice(id: string) {
  const response = await axios.get(\`/api/invoices/\${id}\`)
  return response.data
}
`
const clientAfter = `import { withRetry } from "./retry"

export async function getInvoice(id: string) {
  const response = await withRetry(() => fetch(\`/api/invoices/\${id}\`))
  if (!response.ok) throw new Error(\`Invoice \${id}: \${response.status}\`)
  return response.json()
}
`
const retryAfter = `/** Calls \`run\` again on a 429 or 503, waiting 200 ms, then 400, then 800. */
export async function withRetry(run: () => Promise<Response>, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    const response = await run()
    if ((response.status !== 429 && response.status !== 503) || attempt >= attempts) return response
    await new Promise((done) => setTimeout(done, 200 * 2 ** (attempt - 1)))
  }
}
`

const files: ReadonlyArray<ReviewFile> = [
	{ path: "src/api/client.ts", before: clientBefore, after: clientAfter },
	{ path: "src/api/retry.ts", before: "", after: retryAfter, status: "added" },
]

const Message = UiSchema.TaggedEnum({
	RequestedAddCommentReview: { path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String },
	RequestedDeleteCommentReview: { comment: Schema.String },
	RequestedSendReview: {},
	RequestedLayoutReview: { layout: Schema.Literals(["unified", "split"]) },
	CompletedAgentReply: { comments: Schema.Array(Schema.String) },
})

// stands in for the agent: it reads the comments, changes the code, and answers each
const AnswerReview = Command.make("AnswerReview", { args: { comments: Schema.Array(Schema.String) } }, ({ comments }) =>
	Effect.sleep("2500 millis").pipe(Effect.as(Message.CompletedAgentReply({ comments }))))

const styles = stylex.create({ wide: { inlineSize: "100%" } })

export const ReviewForAgent = Html.component({
	name: "ReviewForAgent",
	model: Schema.Struct({ comments: Schema.Array(ReviewComment), layout: Schema.Literals(["unified", "split"]), next: Schema.Number, outcome: Schema.NullOr(Outcome) }),
	message: Message,
}).make({
	init: () => ({
		comments: [{ id: "c0", path: "src/api/retry.ts", side: "after" as const, line: 4, body: "Retry a network error too, not only 429 and 503.", author: "Grace Liu", state: "addressed" as const,
			reply: "Done: a thrown fetch now counts as a failed attempt." }],
		layout: "unified" as const,
		next: 1,
		outcome: null,
	}),
	update: {
		RequestedAddCommentReview: ($, { path, side, line, body }) => $.evolve({
			comments: (cs) => [...cs, { id: `c${$.model.next}`, path, side, line, body, author: "You", state: "draft" as const }],
			next: (n) => n + 1,
		}),
		RequestedDeleteCommentReview: ($, { comment }) => $.evolve({ comments: (cs) => cs.filter((c) => c.id !== comment) }),
		RequestedSendReview: ($) => {
			const drafts = $.model.comments.filter((c) => c.state === "draft").map((c) => c.id)
			return $.evolve({ comments: (cs) => cs.map((c) => (c.state === "draft" ? { ...c, state: "sent" as const } : c)), outcome: { _tag: "Accepted", request: "send" } })
				.run(AnswerReview.make({ comments: drafts }))
		},
		RequestedLayoutReview: ($, { layout }) => $.evolve({ layout }),
		CompletedAgentReply: ($, { comments }) => $.evolve({
			comments: (cs) => cs.map((c) => (comments.includes(c.id) ? { ...c, state: "addressed" as const, reply: `Done: changed line ${c.line} of ${c.path.split("/").at(-1)} as you asked.` } : c)),
		}),
	},
	view: (h, model) => h.div.attrs(sx(styles.wide)).children(DiffReview(h, {
		props: { id: "ws-4", agentId: "example-diff-review", label: "Changes on maya/fetch-client", files, comments: model.comments, layout: model.layout, can: ["comment", "send"], outcome: model.outcome },
		onEmit: {
			RequestedAddComment: ({ path, side, line, body }) => Message.RequestedAddCommentReview({ path, side, line, body }),
			RequestedDeleteComment: ({ comment }) => Message.RequestedDeleteCommentReview({ comment }),
			RequestedSend: () => Message.RequestedSendReview(),
			RequestedLayout: ({ layout }) => Message.RequestedLayoutReview({ layout }),
			RequestedViewed: () => undefined,
			RequestedOpen: () => undefined,
			RequestedVerdict: () => undefined,
		},
	})),
})
