import type { Html } from "effect/ui/html"
import { FindBar, findMatches, type FindPart } from "../../../../src/ChatFind.ts"

// your page keeps the query and the match shown; each message carries FIND_ATTR with its id
export const ChatFindBar = <M>(h: Html.H<M>, find: { readonly query: string; readonly index: number }, parts: ReadonlyArray<FindPart>, msg: {
	readonly edited: (query: string) => M
	readonly stepped: (by: 1 | -1) => M
	readonly closed: () => M
}) => FindBar(h, { query: find.query, index: find.index, total: findMatches(parts, find.query).length, ...msg })
