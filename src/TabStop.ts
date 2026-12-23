import { Equal } from "effect"
import type { VirtualListScrollTo } from "effect/ui/kit"

// What the lists that draw only the rows near the view share: the row Tab stops at, and going back to
// the top when their order changes.

/** Whether two views sort the same way. A list in another order starts at its top: left alone, it follows the old first row to wherever that went. */
export const sameSort = (a: { readonly sort?: unknown } | undefined, b: { readonly sort?: unknown } | undefined): boolean => Equal.equals(a?.sort ?? [], b?.sort ?? [])

/** The top of a list. A header over the rows would cover the first one scrolled to the edge, so this asks for well above it, and the browser stops at the top. */
export const toTop = (id: number): VirtualListScrollTo => ({ target: { _tag: "Index", index: 0, offset: -1000 }, align: "start", id })

/**
 * The row Tab stops at in a list that draws only the rows near the view: the current one while it's
 * drawn, else the first that is. A list scrolled before it has focus has its current row far from the
 * view and undrawn, and with no other to stop at, Tab would pass over every row. Both are places in
 * the whole list; `drawn` is a virtual list's `items`.
 */
export const tabStopOf = (drawn: ReadonlyArray<number>, current: number): number => (drawn.includes(current) ? current : (drawn[0] ?? current))
