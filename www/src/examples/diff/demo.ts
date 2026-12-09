import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { ChangedFile, ChangedFiles, DiffComment, DiffSide, FileLineRef } from "../../../../src/Diff.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space } from "../../../../src/tokens.stylex.ts"
import { checkoutAfter, checkoutBefore, metricsAfter, testAfter, testBefore } from "./checkout.ts"

// Reviewing a pull request: every file with a tree to jump between them, side by side or in one
// column, and discussions on lines. Hover a line (or Tab to it and use the arrows) and press + to
// comment; click a marker to open its thread.

const styles = stylex.create({
	wide: { inlineSize: "100%" },
	thread: { display: "flex", flexDirection: "column", gap: space.md, maxInlineSize: 560 },
	entry: { margin: 0, fontSize: font.sm, color: color.fg },
	who: { fontWeight: 600, marginInlineEnd: space.sm },
	box: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minBlockSize: 64,
		padding: space.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		resize: "vertical",
	},
	row: { display: "flex", gap: space.sm, justifyContent: "flex-end" },
})

const Note = Schema.Struct({ id: Schema.String, path: Schema.String, side: DiffSide, line: Schema.Number, author: Schema.String, text: Schema.String })
type Note = typeof Note.Type

const Message = UiSchema.TaggedEnum({
	ChangedLayout: { layout: Schema.Literals(["unified", "split"]) },
	RequestedComment: { path: Schema.String, side: DiffSide, line: Schema.Number },
	OpenedComment: { path: Schema.String, comment: Schema.String },
	UpdatedDraft: { text: Schema.String },
	ClickedPost: {},
	ClickedClose: {},
})

const files = (notes: ReadonlyArray<Note>): ReadonlyArray<ChangedFile> => {
	const commentsOn = (path: string): ReadonlyArray<DiffComment> => {
		const threads = new Map<string, DiffComment>()
		for (const n of notes.filter((n) => n.path === path)) {
			const key = `${n.side}:${n.line}`
			const known = threads.get(key)
			threads.set(key, { id: key, side: n.side, line: n.line, count: (known?.count ?? 0) + 1 })
		}
		return [...threads.values()]
	}
	return [
		{ path: "src/billing/checkout.ts", before: checkoutBefore, after: checkoutAfter, comments: commentsOn("src/billing/checkout.ts") },
		{ path: "src/billing/checkout.test.ts", before: testBefore, after: testAfter, comments: commentsOn("src/billing/checkout.test.ts") },
		{ path: "src/billing/metrics.ts", before: "", after: metricsAfter, status: "added", comments: commentsOn("src/billing/metrics.ts") },
	]
}

export const PullRequestReview = Html.component({
	name: "PullRequestReview",
	model: Schema.Struct({
		layout: Schema.Literals(["unified", "split"]),
		notes: Schema.Array(Note),
		open: Schema.NullOr(FileLineRef),
		draft: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({
		layout: "split" as const,
		notes: [
			{ id: "n1", path: "src/billing/checkout.ts", side: "after" as const, line: 8, author: "Grace Liu", text: "Where does the cart id come from when the cart is a guest's?" },
			{ id: "n2", path: "src/billing/checkout.ts", side: "after" as const, line: 8, author: "Ada Lovelace", text: "It's minted when the cart is created, signed in or not." },
		],
		open: null,
		draft: "",
	}),
	update: {
		ChangedLayout: ($, { layout }) => $.evolve({ layout }),
		RequestedComment: ($, ref) => $.evolve({ open: ref, draft: "" }),
		OpenedComment: ($, { path, comment }) => {
			const [side, line] = comment.split(":")
			const same = $.model.open?.path === path && `${$.model.open.side}:${$.model.open.line}` === comment
			return $.evolve({ open: same ? null : { path, side: side === "before" ? "before" : "after", line: Number(line) } })
		},
		UpdatedDraft: ($, { text }) => $.evolve({ draft: text }),
		ClickedPost: ($) => {
			const open = $.model.open
			if (open === null || $.model.draft.trim() === "") return $.model
			// a server would store the comment; here it's added at once
			const note = { id: `n${$.model.notes.length + 1}`, ...open, author: "You", text: $.model.draft.trim() }
			return $.evolve({ notes: (n) => [...n, note], draft: "" })
		},
		ClickedClose: ($) => $.evolve({ open: null, draft: "" }),
	},
	view: (h, model) => {
		const open = model.open
		const here = open === null ? [] : model.notes.filter((n) => n.path === open.path && n.side === open.side && n.line === open.line)
		return h.div.attrs(sx(styles.wide)).children(
			ChangedFiles(h, {
				props: {
					id: "pr-482",
					agentId: "diff-review",
					label: "Changes in #482",
					files: files(model.notes),
					layout: model.layout,
					can: ["comment"],
					openComment: open,
				},
				onEmit: {
					RequestedLayout: ({ layout }) => Message.ChangedLayout({ layout }),
					RequestedComment: ({ path, side, line }) => Message.RequestedComment({ path, side, line }),
					RequestedOpenComment: ({ path, comment }) => Message.OpenedComment({ path, comment }),
					RequestedViewed: () => undefined,
					RequestedOpen: () => undefined,
				},
				slots: {
					thread: h.div.attrs(sx(styles.thread)).children(
						...here.map((n) => h.p.key(n.id).attrs(sx(styles.entry)).children(h.span.attrs(sx(styles.who)).children(n.author), n.text)),
						h.textarea
							.attrs({ "aria-label": here.length === 0 ? "Comment" : "Reply", placeholder: here.length === 0 ? "Leave a comment…" : "Reply…", ...sx(styles.box) })
							.value(model.draft)
							.on("input", ({ value }) => Message.UpdatedDraft({ text: value }))
							// Mod+Enter posts and Escape closes, as in every other comment box here
							.on(
								"keydown",
								({ key, ctrl, meta }) =>
									key === "Enter" && (ctrl || meta) && model.draft.trim() !== ""
										? Message.ClickedPost()
										: key === "Escape"
											? Message.ClickedClose()
											: undefined,
								{ preventDefault: true },
							),
						h.div.attrs(sx(styles.row)).children(
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", Message.ClickedClose()).children("Close"),
							Button(h, { size: "sm", tone: "primary" })
								.disabled(model.draft.trim() === "")
								.on("click", Message.ClickedPost())
								.children(here.length === 0 ? "Comment" : "Reply"),
						),
					),
				},
			}),
		)
	},
})

export const example = { title: "Reviewing a pull request", stage: "fill" }
