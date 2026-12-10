import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CopyText } from "../../../../src/Clipboard.ts"
import { Comments, type CommentThread } from "../../../../src/Comments.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { ada, ben, members, mira, now } from "../_shared/team.ts"

// Each comment's "…" menu holds the app's actions on it. Here, a link to the comment goes to the
// clipboard, and a new task starts from what the comment says.

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 36rem)" },
	said: { margin: 0, minBlockSize: "1.4em", fontSize: font.sm, color: color.muted },
})

const threads: ReadonlyArray<CommentThread> = [
	{
		id: "rollout",
		comments: [
			{ id: "r1", actor: mira, body: "The import times out for files over 40 MB. We should stream the upload.", at: "2026-12-01T09:00:00Z" },
			{ id: "r2", actor: ben, body: "Agreed. Also the progress bar stops at 99% until the last row lands.", at: "2026-12-01T09:20:00Z" },
			{ id: "r3", actor: ada, body: "I'll take the timeout first.", at: "2026-12-01T09:45:00Z", mine: true },
		],
	},
]

const Message = UiSchema.TaggedEnum({
	PickedAction: { action: Schema.String, comment: Schema.String },
	Copied: { copied: Schema.Boolean },
})

export const CommentActions = Html.component({ name: "CommentActions", model: Schema.Struct({ said: Schema.String }), message: Message }).make({
	init: () => ({ said: "" }),
	update: {
		PickedAction: ($, { action, comment }) => {
			const body = threads.flatMap((t) => t.comments).find((c) => c.id === comment)?.body ?? ""
			return action === "copy-link"
				? $.run(CopyText.make({ text: `https://example.com/tasks/IMP-12#comment-${comment}` }).pipe(Command.map((copied) => Message.Copied({ copied }))))
				: $.evolve({ said: `New task: “${body.split(". ")[0]}”` })
		},
		Copied: ($, { copied }) => $.evolve({ said: copied ? "Link copied" : "Couldn't copy the link" }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			Comments(h, {
				props: {
					label: "Comments on IMP-12",
					me: ada,
					mentionables: members,
					now,
					threads,
					more: [
						{ _tag: "Item", value: "copy-link", label: "Copy link" },
						{ _tag: "Item", value: "new-task", label: "New task from comment" },
					],
				},
				onEmit: only({ RequestedAction: ({ action, comment }) => Message.PickedAction({ action, comment }) }),
			}),
			h.p.attrs({ role: "status", ...sx(styles.said) }).children(model.said),
		),
})

export const example = {
	title: "Actions on a comment",
	description: "Give `more` and each comment gets a “…” menu. A pick asks for `RequestedAction` with the comment and its thread.",
	order: 5,
}
