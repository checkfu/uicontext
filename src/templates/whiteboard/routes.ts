import { Route } from "effect/ui"
import { Schema } from "effect"

// Home opens the team's first board in the browser and lists the boards on a phone; Boards lists the
// team's boards, in a folder or the trash. A board's link can name a frame to bring into view. Build
// links with `BoardRoute.print`.
export const BoardRoute = Route.union({
	Home: Route.make("/", { search: { section: Schema.optional(Schema.String) } }),
	Boards: Route.make("/boards", { search: { folder: Schema.optional(Schema.String) } }),
	Board: Route.make("/boards/:id", { params: { id: Schema.String }, search: { section: Schema.optional(Schema.String) } }),
	NotFound: Route.make("/*"),
})
export type BoardRoute = typeof BoardRoute.Type

export const boardHref = (id: string, section?: string) =>
	BoardRoute.print(BoardRoute.Board({ params: { id }, search: section === undefined ? {} : { section } }))

export const boardsHref = (folder?: string) => BoardRoute.print(BoardRoute.Boards({ search: folder === undefined ? {} : { folder } }))
