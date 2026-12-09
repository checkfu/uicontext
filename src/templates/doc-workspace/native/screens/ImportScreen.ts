import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { FilePicker } from "../../../../native/FilePicker.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { PickedFile } from "../../../../FilePicker.core.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { ImportText, ImportTexts } from "../../writes.ts"

// `/import` on a phone: a Markdown file becomes a private page (its first heading the title), a CSV a
// private page holding a database of its rows, as in the browser. The file comes from the app's
// picker; the page replaces this screen once it's made, so Back skips it.

const ImportMessage = UiSchema.TaggedEnum({
	Picked: { files: Schema.Array(PickedFile) },
	Imported: { page: Schema.String },
})

const ACCEPT = [".md", ".markdown", ".txt", ".csv", ".tsv", "text/markdown", "text/plain", "text/csv", "text/tab-separated-values"]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	body: { padding: t.space.xl, gap: t.space.lg },
	intro: { ...t.type.body, color: t.color.muted },
	busy: { ...t.type.meta, color: t.color.muted },
} as const))

export const ImportScreen = Native.component({
	name: "ImportScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ importing: Schema.NullOr(Schema.String) }),
	message: ImportMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ importing: null }),
	update: {
		Picked: ($, { files }) => {
			const [file] = files
			if ($.model.importing !== null || file === undefined) return $.model
			// one file is one page; several land under a page of their own
			const name = files.length === 1 ? file.name : "Imported files"
			const made = files.length === 1
				? ImportText.make({ name: file.name, text: file.text ?? "" })
				: ImportTexts.make({ name, files: files.map((f) => ({ path: f.name, text: f.text ?? "" })) })
			return $.evolve({ importing: name }).run(made.pipe(Command.map((page) => ImportMessage.Imported({ page }))))
		},
		Imported: ($, { page }) => $.evolve({ importing: null }).run(Router.replace(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		return h.scroll.style(s.screen).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			// under a large title the intro sits right below it
			h.view.style({ ...s.body, ...(drawsLargeTitle(h, page) ? { paddingTop: 0 } : {}) }).children(
				h.text.style(s.intro).children("A Markdown file becomes a page; a CSV becomes a database of its rows. Several files land together under one page. All land in Private."),
				FilePicker(h, {
					key: "file",
					props: { label: "Choose Markdown or CSV files", accept: ACCEPT, read: "text", multiple: true, ...(model.importing === null ? {} : { disabledReason: `Importing ${model.importing}…` }) },
					onEmit: { Picked: ({ files }) => ImportMessage.Picked({ files }) },
				}),
			),
		)
	},
})
