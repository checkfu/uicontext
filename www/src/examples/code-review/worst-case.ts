import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { DiffSide } from "../../../../src/Diff.ts"
import { DiffReview, ReviewComment, type ReviewFile } from "../../../../src/DiffReview.ts"
import { sx } from "../../../../src/Sx.ts"
import { christopher, germanLabel, longUrl } from "../_shared/worst-data.ts"

// A path too long for its header with a minified line that never breaks, Arabic and Chinese strings,
// a removed file, comments with a bare link, a German compound, one letter and an emoji, an agent's
// long reply, and 1,284 drafts waiting to be sent.

const styles = stylex.create({ wide: { inlineSize: "100%" } })

const token = "aHR0cHM6Ly9leGFtcGxlLmNvbS9pbnZvaWNlcy85ZjhlN2Q2YzViNGEzZjJlMWQwYzliOGE3ZjZlNWQ0YzNiMmExZjBlOWQ4YzdiNmE1ZjRlM2Qy"
const deep = "packages/design-system/src/components/navigation/sidebar/workspace-switcher/WorkspaceSwitcherMenuItemWithKeyboardShortcut.config.ts"

const files: ReadonlyArray<ReviewFile> = [
	{ path: deep, before: `export const config={retries:3,token:"${token}"};\n`, after: `export const config={retries:1284,token:"${token}",callback:"${longUrl}"};\n` },
	{
		path: "locales/messages.ts",
		before: `export const sent = {\n  ar: "تم إرسال الفاتورة",\n  zh: "发票已发送",\n}\n`,
		after: `export const sent = {\n  ar: "تم إرسال الفاتورة إلى شركة نورثويند للصناعات القابضة",\n  zh: "发票已发送给王秀英 🧾",\n}\n`,
	},
	{ path: "docs/old-guide.md", before: "# Old guide\n\nThis page moved.\n", after: "", status: "removed" },
]

const seeded: ReadonlyArray<ReviewComment> = [
	{ id: "c1", path: deep, side: "after", line: 1, body: `The callback should be configurable, not ${longUrl}`, author: christopher.name, state: "addressed", reply: `Done: the callback now comes from the workspace settings, under ${germanLabel}, and falls back to the old address only when the setting is empty, which keeps every existing workspace working without a migration.` },
	{ id: "c2", path: "locales/messages.ts", side: "after", line: 2, body: "هل الاسم القانوني صحيح؟", author: "Đặng Thị Ngọc Hân", state: "sent" },
	{ id: "c3", path: "locales/messages.ts", side: "after", line: 3, body: "🧾?", author: "J", state: "draft" },
	...Array.from({ length: 1_281 }, (_, i): ReviewComment => ({ id: `d${i}`, path: deep, side: "after", line: 1, body: "x", author: "J", state: "draft" })),
]

const Message = UiSchema.TaggedEnum({
	RequestedAdd: { path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String },
	RequestedDelete: { comment: Schema.String },
	RequestedLayout: { layout: Schema.Literals(["unified", "split"]) },
	RequestedSend: {},
})

export const CodeReviewWorstCase = Html.component({
	name: "CodeReviewWorstCase",
	model: Schema.Struct({ comments: Schema.Array(ReviewComment), layout: Schema.Literals(["unified", "split"]), next: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ comments: seeded, layout: "unified" as const, next: 0 }),
	update: {
		RequestedAdd: ($, { path, side, line, body }) => $.evolve({
			comments: (cs) => [...cs, { id: `n${$.model.next}`, path, side, line, body, author: "You", state: "draft" as const }],
			next: (n) => n + 1,
		}),
		RequestedDelete: ($, { comment }) => $.evolve({ comments: (cs) => cs.filter((c) => c.id !== comment) }),
		RequestedLayout: ($, { layout }) => $.evolve({ layout }),
		RequestedSend: ($) => $.evolve({ comments: (cs) => cs.map((c) => (c.state === "draft" ? { ...c, state: "sent" as const } : c)) }),
	},
	view: (h, model) => h.div.attrs(sx(styles.wide)).children(DiffReview(h, {
		props: { id: "worst", agentId: "code-review-worst", label: "Changes on agent/configurable-callback", files, comments: model.comments, layout: model.layout, can: ["comment", "send"] },
		onEmit: {
			RequestedAddComment: ({ path, side, line, body }) => Message.RequestedAdd({ path, side, line, body }),
			RequestedDeleteComment: ({ comment }) => Message.RequestedDelete({ comment }),
			RequestedSend: () => Message.RequestedSend(),
			RequestedLayout: ({ layout }) => Message.RequestedLayout({ layout }),
			RequestedViewed: () => undefined,
			RequestedOpen: () => undefined,
			RequestedVerdict: () => undefined,
		},
	})),
})

export const example = { title: "Worst case", stage: "fill" }
