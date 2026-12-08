import { Schema } from "effect"
import type { ChannelMessage } from "../../../Channel.core.ts"
import type { MessageAttachment } from "../../../Conversation.core.ts"
import type { Actor } from "../../../domain/Actor.ts"
import type { LightboxItem } from "../../../Lightbox.core.ts"

// The files shared in a conversation, newest first, and the filters over them: what kind of file
// and who shared it. The browser's Files tab and the phone's Files screen both read them from here.

export const FileKind = /* @__PURE__ */ Schema.Literals(["images", "documents", "spreadsheets", "other"])
export type FileKind = typeof FileKind.Type

export const FileFilter = /* @__PURE__ */ Schema.Struct({
	/** null for every kind */
	kind: Schema.NullOr(FileKind),
	/** a person's id, or null for anyone */
	from: Schema.NullOr(Schema.String),
})
export type FileFilter = typeof FileFilter.Type
export const anyFile: FileFilter = { kind: null, from: null }

export interface SharedFile {
	readonly file: MessageAttachment
	/** the message it came with */
	readonly message: string
	readonly actor: Actor
	readonly at: string
}

const extension = (name: string) => /\.([a-z0-9]+)$/iu.exec(name)?.[1]?.toLowerCase() ?? ""

export const fileKind = (file: Pick<MessageAttachment, "name" | "type">): FileKind => {
	const type = file.type ?? ""
	const ext = extension(file.name)
	if (type.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) return "images"
	if (type.includes("spreadsheet") || type.includes("excel") || type === "text/csv" || ["csv", "xls", "xlsx", "numbers"].includes(ext)) return "spreadsheets"
	if (type === "application/pdf" || type.includes("word") || type.includes("presentation") || type.startsWith("text/") || ["pdf", "doc", "docx", "md", "txt", "ppt", "pptx", "key"].includes(ext)) return "documents"
	return "other"
}

export const kindLabels: Record<FileKind, string> = { images: "Images", documents: "Documents", spreadsheets: "Spreadsheets", other: "Other" }

/** Every file sent in `messages`, newest first; a deleted message's files are gone with it. */
export const sharedFiles = (messages: ReadonlyArray<ChannelMessage>): ReadonlyArray<SharedFile> =>
	messages
		.filter((m) => m.deleted !== true)
		.flatMap((m) => (m.attachments ?? []).map((file) => ({ file, message: m.id, actor: m.actor, at: m.at })))
		.sort((a, b) => b.at.localeCompare(a.at))

export const filterFiles = (files: ReadonlyArray<SharedFile>, filter: FileFilter): ReadonlyArray<SharedFile> =>
	files.filter((f) => (filter.kind === null || fileKind(f.file) === filter.kind) && (filter.from === null || f.actor.id === filter.from))

/** The kinds present, in a fixed order, with how many of each the person filter leaves. */
export const kindChoices = (files: ReadonlyArray<SharedFile>, filter: FileFilter) => {
	const from = filterFiles(files, { ...filter, kind: null })
	return FileKind.literals
		.map((kind) => ({ kind, label: kindLabels[kind], count: from.filter((f) => fileKind(f.file) === kind).length }))
		.filter((c) => c.count > 0 || c.kind === filter.kind)
}

/** The people who shared files, most files first, then by name. */
export const sharerChoices = (files: ReadonlyArray<SharedFile>) => {
	const counts = new Map<string, { readonly actor: Actor; count: number }>()
	for (const f of files) {
		const seen = counts.get(f.actor.id)
		if (seen === undefined) counts.set(f.actor.id, { actor: f.actor, count: 1 })
		else seen.count += 1
	}
	return [...counts.values()].sort((a, b) => b.count - a.count || a.actor.name.localeCompare(b.actor.name))
}

/** What the filters leave, said plainly: "No images from Mira Patel". */
export const noFilesText = (filter: FileFilter, files: ReadonlyArray<SharedFile>) => {
	if (filter.kind === null && filter.from === null) return "No files yet. Files people share here show up in this list."
	const what = filter.kind === null ? "files" : kindLabels[filter.kind].toLowerCase()
	const who = filter.from === null ? "" : ` from ${files.find((f) => f.actor.id === filter.from)?.actor.name ?? "them"}`
	return `No ${what}${who}.`
}

/** The images among `files`, as a lightbox shows them. */
export const imageItems = (files: ReadonlyArray<SharedFile>): ReadonlyArray<LightboxItem> =>
	files.flatMap(({ file, actor }) => fileKind(file) !== "images" || file.href === undefined ? [] : [{
		id: file.id,
		src: file.href,
		alt: file.name,
		...(file.preview === undefined ? {} : { thumb: file.preview }),
		caption: file.name,
		credit: actor.name,
		width: file.width ?? 640,
		height: file.height ?? 400,
	}])
