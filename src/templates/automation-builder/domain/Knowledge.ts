import { Query } from "effect/ui"
import { Schema } from "effect"
import type { UploadAccept } from "../../../domain/Upload.ts"

// Knowledge files: a person's own library that AI steps answer from. An AI step's "Knowledge files"
// choice reads the passages that bear on its data each time it runs, as the workflow's owner; nothing
// is copied into run history. A file is kept within 5 MB, on a shelf of at most 50.

export const KnowledgeTag = /* @__PURE__ */ Query.Tag("automation-builder/knowledge")

export class KnowledgeRefused extends Schema.TaggedError<KnowledgeRefused>()("KnowledgeRefused", { reason: Schema.String }) {}

export const KnowledgeFile = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** in bytes */
	size: Schema.Number,
	/** ISO 8601 */
	added: Schema.String,
	/** how many AI step runs have read it */
	reads: Schema.Number,
})
export type KnowledgeFile = typeof KnowledgeFile.Type

export const MAX_FILE = 5 * 1024 * 1024
export const MAX_FILES = 50

/** What the library takes, for the browser's drop zone and the phone's picker. */
export const knowledgeAccept: UploadAccept = {
	types: [".pdf", ".docx", ".pptx", ".xlsx", ".txt", ".md", ".csv"],
	typeLabel: "PDF, Word, PowerPoint, Excel or text",
	typeNoun: "a file an AI step can read",
	maxSize: MAX_FILE,
	maxFiles: MAX_FILES,
}

/** Why a file can't be kept, or nothing when it can. */
export const keepProblem = (shelf: ReadonlyArray<KnowledgeFile>, file: { readonly name: string; readonly size: number }): string | undefined => {
	const ext = file.name.includes(".") ? `.${file.name.split(".").at(-1)!.toLowerCase()}` : ""
	if (!knowledgeAccept.types!.includes(ext)) return `${file.name} isn’t PDF, Word, PowerPoint, Excel or text.`
	if (file.size === 0) return `${file.name} is empty.`
	if (file.size > MAX_FILE) return `${file.name} is over 5 MB.`
	if (shelf.length >= MAX_FILES) return `You have ${MAX_FILES} files, the most there’s room for. Remove one first.`
	if (shelf.some((f) => f.name === file.name)) return `You already have ${file.name}. Remove it first to replace it.`
	return undefined
}

/** "Read by 12 runs", "Not read yet" */
export const readsLabel = (reads: number) => (reads === 0 ? "Not read yet" : `Read by ${reads} ${reads === 1 ? "run" : "runs"}`)
