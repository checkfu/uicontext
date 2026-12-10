import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { DiffSide } from "../../../../src/Diff.ts"
import { DiffReview, ReviewComment, type ReviewFile, ReviewVerdict } from "../../../../src/DiffReview.ts"
import { sx } from "../../../../src/Sx.ts"

export const example = {
	title: "Approve or request changes",
	description: "A teammate’s change; Show files opens its file tree. Comment on lines, sum up, then Approve, Request changes or only Comment. Requesting changes needs a summary or a comment.",
	stage: "fill",
	order: 2,
}

const files: ReadonlyArray<ReviewFile> = [
	{ path: "src/billing/late-fee.ts", status: "added", before: "", after: "export const lateFee = (days: number, amount: number) =>\n  days <= 7 ? 0 : Math.round(amount * 0.015 * Math.ceil(days / 30))\n" },
	{ path: "src/billing/invoice.ts", before: "export const total = (lines: number[]) => lines.reduce((a, b) => a + b, 0)\n", after: "import { lateFee } from \"./late-fee\"\n\nexport const total = (lines: number[], daysLate = 0) => {\n  const sum = lines.reduce((a, b) => a + b, 0)\n  return sum + lateFee(daysLate, sum)\n}\n" },
	{ path: "test/billing/late-fee.test.ts", status: "added", before: "", after: "import { lateFee } from \"../../src/billing/late-fee\"\n\ntest(\"no fee in the first week\", () => expect(lateFee(7, 100)).toBe(0))\n" },
]

const Message = UiSchema.TaggedEnum({
	Added: { path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String },
	Deleted: { comment: Schema.String },
	Judged: { verdict: ReviewVerdict, comments: Schema.Array(Schema.String) },
})

const styles = stylex.create({ wide: { inlineSize: "100%" } })

export const ApproveOrRequest = Html.component({
	name: "ApproveOrRequest",
	model: Schema.Struct({ comments: Schema.Array(ReviewComment), next: Schema.Number, verdict: Schema.NullOr(ReviewVerdict) }),
	message: Message,
}).make({
	init: () => ({ comments: [], next: 1, verdict: null }),
	update: {
		Added: ($, { path, side, line, body }) => $.evolve({ comments: (cs) => [...cs, { id: `v${$.model.next}`, path, side, line, body, author: "You", state: "draft" as const }], next: (n) => n + 1 }),
		Deleted: ($, { comment }) => $.evolve({ comments: (cs) => cs.filter((c) => c.id !== comment) }),
		Judged: ($, { verdict, comments }) => $.evolve({ verdict, comments: (cs) => cs.map((c) => (comments.includes(c.id) ? { ...c, state: "sent" as const } : c)) }),
	},
	view: (h, model) => h.div.attrs(sx(styles.wide)).children(DiffReview(h, {
		props: { id: "pr-212", agentId: "example-review-verdict", label: "Late fees on overdue invoices", files, comments: model.comments, can: ["comment", "verdict", "view"], ...(model.verdict === null ? {} : { verdict: model.verdict }) },
		onEmit: {
			RequestedAddComment: ({ path, side, line, body }) => Message.Added({ path, side, line, body }),
			RequestedDeleteComment: ({ comment }) => Message.Deleted({ comment }),
			RequestedVerdict: ({ verdict, comments }) => Message.Judged({ verdict, comments }),
			RequestedSend: () => undefined,
			RequestedLayout: () => undefined,
			RequestedViewed: () => undefined,
			RequestedOpen: () => undefined,
		},
	})),
})
