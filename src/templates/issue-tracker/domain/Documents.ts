import { Query } from "effect/ui"
import { Schema } from "effect"
import { Block } from "../../../Blocks.ts"
import { CommentThread } from "../../../domain/Comment.ts"

// Documents: specs, notes and handbooks written beside the issues. Each lives in one place: a
// project, an issue, or a team on its own. Lists show the newest edit first; a document in the trash
// is folded away and can come back. Its discussion is threads of comments, as on an issue.

export const DocumentsTag = /* @__PURE__ */ Query.Tag("issue-tracker/documents")

/** Where a document lives. */
export const DocumentHome = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Project", { project: Schema.String }),
	Schema.TaggedStruct("Issue", { issue: Schema.String }),
	Schema.TaggedStruct("Team", { team: Schema.String }),
])
export type DocumentHome = typeof DocumentHome.Type

/** A row of a document list: everything but the content and the discussion. */
export const DocumentSummary = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** an emoji, or "" for none */
	icon: Schema.String,
	home: DocumentHome,
	author: Schema.String,
	updatedBy: Schema.String,
	updatedAt: Schema.String,
	trashed: Schema.Boolean,
})
export type DocumentSummary = typeof DocumentSummary.Type

export const DocumentDetail = /* @__PURE__ */ Schema.Struct({
	...DocumentSummary.fields,
	createdAt: Schema.String,
	/** saves so far: a save names the count it started from, so it can't silently undo another's */
	edits: Schema.optional(Schema.Number),
	blocks: Schema.Array(Block),
	threads: Schema.Array(CommentThread),
})
export type DocumentDetail = typeof DocumentDetail.Type

/** Why a save didn't go: someone saved the document after the version it started from. */
export const DOCUMENT_CHANGED = "Someone else saved this document while you were editing it."

/** How many saves a document has had: the version a save starts from. */
export const editsOf = (doc: { readonly edits?: number | undefined }) => doc.edits ?? 0

/** Someone else saved since `base`, the version the person started editing from. */
export const changedSince = (doc: { readonly edits?: number | undefined }, base: number | null) => base !== null && editsOf(doc) > base

export class DocumentNotFound extends Schema.TaggedError<DocumentNotFound>()("DocumentNotFound", { id: Schema.String }) {}

/** What a write to a document's discussion does. */
export const DocumentCommentChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Post", { thread: Schema.NullOr(Schema.String), body: Schema.String }),
	Schema.TaggedStruct("React", { comment: Schema.String, emoji: Schema.String, on: Schema.Boolean }),
	Schema.TaggedStruct("Edit", { comment: Schema.String, body: Schema.String }),
	Schema.TaggedStruct("Delete", { comment: Schema.String }),
])
export type DocumentCommentChange = typeof DocumentCommentChange.Type

export const sameHome = (a: DocumentHome, b: DocumentHome) =>
	a._tag === b._tag && (a._tag === "Project" ? a.project === (b as typeof a).project : a._tag === "Issue" ? a.issue === (b as typeof a).issue : a.team === (b as typeof a).team)

/** The documents in `home`, newest edit first, and those in the trash apart. */
export const documentsIn = (all: ReadonlyArray<DocumentSummary>, home: DocumentHome) => {
	const mine = all.filter((d) => sameHome(d.home, home)).toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
	return { live: mine.filter((d) => !d.trashed), trashed: mine.filter((d) => d.trashed) }
}

/** Why a title can't be saved, or null. */
export const titleProblem = (title: string) =>
	title.trim() === "" ? "Give the document a title." : title.trim().length > 200 ? "Keep the title under 200 characters." : null
