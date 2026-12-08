import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { Dropzone } from "../../../../upload/Dropzone.ts"
import { only } from "../../../../Emit.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { PagesTag, TreeTag } from "../../domain/Doc.ts"
import { DocWorkspaceRoute, homeHref, SIDEBAR } from "../../routes.ts"
import { Docs, DocsLive } from "../../services/Docs.ts"

// `/import`: a Markdown file becomes a private page (its first heading the title), a CSV a private
// page holding a database of its rows, with each column's kind read from its values.

export const ImportPageMessage = UiSchema.TaggedEnum({
	PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
	Imported: { page: Schema.String },
	FailedImport: {},
})

export class ImportFile extends Command.Service<ImportFile>()("doc-workspace/ImportFile", {
	args: { file: Schema.instanceOf(File) },
	success: Schema.String,
	invalidates: () => [PagesTag, TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ file }) =>
		Effect.promise(() => file.text()).pipe(Effect.flatMap((text) => docs.importFile(file.name, text)), Effect.map((page) => page.id))))
}

const styles = stylex.create({
	body: { width: "100%", maxWidth: 640, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	intro: { margin: 0, marginBottom: space.lg, color: color.muted, fontSize: font.sm },
	failed: { margin: 0, marginTop: space.md, color: color.danger, fontSize: font.sm },
})

export const ImportPageNoDeps = Html.component({
	name: "DocImport",
	model: Schema.Struct({ busy: Schema.Boolean, failed: Schema.Boolean }),
	message: ImportPageMessage,
}).make({
	init: () => ({ busy: false, failed: false }),
	update: {
		PickedFiles: ($, { files }) => {
			const file = files[0]
			return file === undefined ? $.model : $.evolve({ busy: true, failed: false }).run(ImportFile.make({ file }).pipe(Command.match({
				onSuccess: (page) => ImportPageMessage.Imported({ page }),
				onFailure: () => ImportPageMessage.FailedImport(),
			})))
		},
		Imported: ($, { page }) => $.evolve({ busy: false }).run(Router.push(DocWorkspaceRoute, DocWorkspaceRoute.Page({ params: { id: page } })).pipe(Command.asNoop)),
		FailedImport: ($) => $.evolve({ busy: false, failed: true }),
	},
	view: (h, model) => h.div.attrs(sx(frame.page)).children(
		PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Fieldnotes", href: homeHref() }, { label: "Import" }] }),
		h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.p.attrs(sx(styles.intro)).children("A Markdown file becomes a page; a CSV becomes a database of its rows. Both land in Private."),
			Dropzone(h, {
				key: "file",
				props: {
					label: "Import a file",
					prompt: model.busy ? "Importing…" : "Drop a Markdown or CSV file here, or choose one",
					accept: { types: [".md", ".markdown", ".txt", ".csv", ".tsv"], typeLabel: "Markdown or CSV", typeNoun: "a file we can import", maxFiles: 1, maxSize: 5 * 1024 * 1024 },
					multiple: false,
					page: true,
					disabledReason: model.busy ? "Importing…" : null,
				},
				onEmit: only({ RequestedPick: ({ files }) => ImportPageMessage.PickedFiles({ files }) }),
			}),
			model.failed && h.p.attrs({ role: "alert", ...sx(styles.failed) }).children("Couldn’t import that file. Try again."),
		)),
	),
})

export const ImportPage = ImportPageNoDeps.pipe(Component.provide(ImportFile.layer.pipe(Layer.provide(DocsLive))))
