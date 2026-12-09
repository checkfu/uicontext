import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { FilePicker } from "../../../../native/FilePicker.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { PickedFile } from "../../../../FilePicker.core.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { ImportPicked } from "../../writes.ts"

// `/import` on a phone: a Markdown file becomes a private page (its first heading the title), a CSV a
// private page holding a database of its rows, and a zip a page with its folders as pages, as in the
// browser. The files come from the app's picker as bytes; the page replaces this screen once it's
// made, so Back skips it.

const ImportMessage = UiSchema.TaggedEnum({
	Picked: { files: Schema.Array(PickedFile) },
	Imported: { page: Schema.String },
	Failed: { reason: Schema.String },
})

const ACCEPT = [".md", ".markdown", ".txt", ".csv", ".tsv", ".zip", "text/markdown", "text/plain", "text/csv", "text/tab-separated-values", "application/zip"]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	body: { padding: t.space.xl, gap: t.space.lg },
	intro: { ...t.type.body, color: t.color.muted },
	failed: { ...t.type.meta, color: t.color.danger },
} as const))

export const ImportScreen = Native.component({
	name: "ImportScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ importing: Schema.NullOr(Schema.String), failed: Schema.NullOr(Schema.String) }),
	message: ImportMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ importing: null, failed: null }),
	update: {
		Picked: ($, { files }) => {
			const [file] = files
			if ($.model.importing !== null || file === undefined) return $.model
			const name = files.length === 1 ? file.name : "Imported files"
			const picked = files.map((f) => ({ name: f.name, base64: f.base64 ?? "" }))
			return $.evolve({ importing: name, failed: null }).run(ImportPicked.make({ files: picked }).pipe(Command.match({
				onSuccess: (page) => ImportMessage.Imported({ page }),
				onFailure: ({ reason }) => ImportMessage.Failed({ reason }),
			})))
		},
		Imported: ($, { page }) => $.evolve({ importing: null }).run(Router.replace(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)),
		Failed: ($, { reason }) => $.evolve({ importing: null, failed: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		return h.scroll.style(s.screen).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			// under a large title the intro sits right below it
			h.view.style({ ...s.body, ...(drawsLargeTitle(h, page) ? { paddingTop: 0 } : {}) }).children(
				h.text.style(s.intro).children("A Markdown file becomes a page; a CSV becomes a database of its rows. A zip, or several files, lands as one page with its folders as pages under it. All land in Private."),
				FilePicker(h, {
					key: "file",
					props: { label: "Choose files", accept: ACCEPT, read: "bytes", multiple: true, ...(model.importing === null ? {} : { disabledReason: `Importing ${model.importing}…` }) },
					onEmit: { Picked: ({ files }) => ImportMessage.Picked({ files }) },
				}),
				model.failed !== null && h.text.style(s.failed).prop("role", "alert").children(model.failed),
			),
		)
	},
})
