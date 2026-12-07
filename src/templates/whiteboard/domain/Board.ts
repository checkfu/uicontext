import { Query } from "effect/ui"
import { Schema } from "effect"
import { Shape } from "../../../canvas/Scene.ts"
import { CommentThread } from "../../../domain/Comment.ts"
import { Actor } from "../../../domain/Actor.ts"
import { LibraryItem } from "../components/library.ts"

// A board: one infinite page of shapes, sticky notes, ink and arrows, split into frames; the people
// on it; comment threads pinned where they were left; and the pieces its team saved to the Library.

export const BoardThread = /* @__PURE__ */ Schema.Struct({ ...CommentThread.fields, x: Schema.Number, y: Schema.Number, shape: Schema.NullOr(Schema.String) })
export type BoardThread = typeof BoardThread.Type

export const BoardMember = /* @__PURE__ */ Schema.Struct({ ...Actor.fields, color: Schema.String })
export type BoardMember = typeof BoardMember.Type

/** Who the share link lets in, and what they can do. */
export const LinkAccess = /* @__PURE__ */ Schema.Literals(["edit", "view", "off"])
export type LinkAccess = typeof LinkAccess.Type

export const Board = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	team: Schema.String,
	shapes: Schema.Array(Shape),
	threads: Schema.Array(BoardThread),
	members: Schema.Array(BoardMember),
	me: BoardMember,
	/** drawn by hand (true) or clean */
	sketch: Schema.Boolean,
	access: LinkAccess,
	library: Schema.Array(LibraryItem),
})
export type Board = typeof Board.Type

/** A board in the list: enough to pick it. */
export const BoardSummary = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, team: Schema.String, shapes: Schema.Number })
export type BoardSummary = typeof BoardSummary.Type

export class BoardNotFound extends Schema.TaggedError<BoardNotFound>()("BoardNotFound", { id: Schema.String }) {}

export const BoardsTag = Query.Tag("whiteboard/Boards")
