import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { accepted, Outcome } from "../../../../src/domain/Outcome.ts"
import { RecordFile, RecordFiles } from "../../../../src/RecordFiles.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Files on an issue",
	description: "Add files, or drop or paste them anywhere on the page. Pictures show their thumbnail; each opens or can be removed.",
}

const styles = stylex.create({ frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 28rem)" } })

const picture = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'%3E%3Crect width='4' height='3' fill='%23d9e4f2'/%3E%3Crect x='1' y='1' width='2' height='1' fill='%234a6fa5'/%3E%3C/svg%3E"

const Message = UiSchema.TaggedEnum({
	Added: { request: Schema.String, files: Schema.Array(RecordFile) },
	Removed: { request: Schema.String, file: Schema.String },
})

export const RecordFilesDemo = Html.component({
	name: "RecordFilesDemo",
	model: Schema.Struct({ files: Schema.Array(RecordFile), outcome: Schema.NullOr(Outcome) }),
	message: Message,
}).make({
	init: () => ({
		files: [
			{ id: "f1", name: "Checkout total off by a cent.png", type: "image/png", size: 182_000, uri: picture },
			{ id: "f2", name: "Rounding rules.pdf", type: "application/pdf", size: 1_240_000, uri: "" },
		],
		outcome: null,
	}),
	update: {
		// the app uploads each file from its `uri`, stores it, and answers
		Added: ($, { request, files }) => $.evolve({ files: (all) => [...all, ...files], outcome: accepted(request) }),
		Removed: ($, { request, file }) => $.evolve({ files: (all) => all.filter((f) => f.id !== file), outcome: accepted(request) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			RecordFiles(h, {
				key: "files",
				props: { id: "ENG-42", files: model.files, can: ["add", "remove"], outcome: model.outcome },
				onEmit: {
					RequestedAdd: ({ request, files }) => Message.Added({ request, files }),
					RequestedRemove: ({ request, file }) => Message.Removed({ request, file }),
				},
			}),
		),
})
