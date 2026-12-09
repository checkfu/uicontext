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
import { unzipFiles, ZipUnreadable } from "../../../../domain/Zip.ts"

// `/import`: a Markdown file becomes a private page (its first heading the title), a CSV a private
// page holding a database of its rows, with each column's kind read from its values. A zip, or several
// files at once, lands under one page named for it, each folder a page between.

export const ImportPageMessage = UiSchema.TaggedEnum({
	PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
	Imported: { page: Schema.String },
	Failed: { reason: Schema.String },
})

/** Why the files couldn't be imported. */
export class ImportFailed extends Schema.TaggedError<ImportFailed>()("ImportFailed", { reason: Schema.String }) {}

/** The files picked, as paths and text: a zip's contents, or each file by name. */
const filesOf = async (files: ReadonlyArray<File>) => {
	const out: Array<{ readonly path: string; readonly text: string }> = []
	const utf8 = new TextDecoder()
	for (const file of files) {
		if (/\.zip$/iu.test(file.name)) {
			for (const entry of await unzipFiles(new Uint8Array(await file.arrayBuffer()))) out.push({ path: entry.path, text: utf8.decode(entry.data) })
		} else out.push({ path: file.name, text: await file.text() })
	}
	return out
}

export class ImportFile extends Command.Service<ImportFile>()("doc-workspace/ImportFile", {
	args: { files: Schema.Array(Schema.instanceOf(File)) },
	success: Schema.String,
	error: ImportFailed,
	invalidates: () => [PagesTag, TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ files }) => {
		const [only] = files
		// one Markdown or CSV file is one page; a zip or several files land under a page of their own
		if (files.length === 1 && only !== undefined && !/\.zip$/iu.test(only.name)) {
			return Effect.promise(() => only.text()).pipe(Effect.flatMap((text) => docs.importFile(only.name, text)), Effect.map((page) => page.id))
		}
		const name = files.length === 1 && only !== undefined ? only.name : "Imported files"
		return Effect.tryPromise({ try: () => filesOf(files), catch: (e) => new ImportFailed({ reason: e instanceof ZipUnreadable ? e.message : "Those files couldn’t be read." }) }).pipe(
			Effect.flatMap((read) => docs.importFiles(name, read)),
			Effect.map((page) => page.id),
		)
	}))
}

const styles = stylex.create({
	body: { width: "100%", maxWidth: 640, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	intro: { margin: 0, marginBottom: space.lg, color: color.muted, fontSize: font.sm },
	failed: { margin: 0, marginTop: space.md, color: color.danger, fontSize: font.sm },
})

export const ImportPageNoDeps = Html.component({
	name: "DocImport",
	model: Schema.Struct({ busy: Schema.Boolean, failed: Schema.NullOr(Schema.String) }),
	message: ImportPageMessage,
}).make({
	init: () => ({ busy: false, failed: null }),
	update: {
		PickedFiles: ($, { files }) => {
			if (files.length === 0 || $.model.busy) return $.model
			return $.evolve({ busy: true, failed: null }).run(ImportFile.make({ files }).pipe(Command.match({
				onSuccess: (page) => ImportPageMessage.Imported({ page }),
				onFailure: ({ reason }) => ImportPageMessage.Failed({ reason }),
			})))
		},
		Failed: ($, { reason }) => $.evolve({ busy: false, failed: reason }),
		Imported: ($, { page }) => $.evolve({ busy: false }).run(Router.push(DocWorkspaceRoute, DocWorkspaceRoute.Page({ params: { id: page } })).pipe(Command.asNoop)),
	},
	view: (h, model) => h.div.attrs(sx(frame.page)).children(
		PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Fieldnotes", href: homeHref() }, { label: "Import" }] }),
		h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.p.attrs(sx(styles.intro)).children("A Markdown file becomes a page; a CSV becomes a database of its rows. A zip, or several files, lands as one page with its folders as pages under it. All land in Private."),
			Dropzone(h, {
				key: "file",
				props: {
					label: "Import a file",
					prompt: model.busy ? "Importing…" : "Drop Markdown, CSV or a zip of them here, or choose files",
					accept: { types: [".md", ".markdown", ".txt", ".csv", ".tsv", ".zip"], typeLabel: "Markdown, CSV or zip", typeNoun: "a file we can import", maxFiles: 200, maxSize: 50 * 1024 * 1024 },
					multiple: true,
					page: true,
					disabledReason: model.busy ? "Importing…" : null,
				},
				onEmit: only({ RequestedPick: ({ files }) => ImportPageMessage.PickedFiles({ files }) }),
			}),
			model.failed !== null && h.p.attrs({ role: "alert", ...sx(styles.failed) }).children(model.failed),
		)),
	),
})

export const ImportPage = ImportPageNoDeps.pipe(Component.provide(ImportFile.layer.pipe(Layer.provide(DocsLive))))
