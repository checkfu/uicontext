import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Board } from "../../src/Board.ts"
import type { Item, Property } from "../../src/domain/Record.ts"
import { only } from "../../src/Emit.ts"
import { RecordList } from "../../src/RecordList.ts"
import { find, mount, until } from "./harness.ts"

// The peek card: Space shows the focused record in a card over the view, focus stays on the row or
// card, j and k (and the arrows) move the card with focus, and Escape or Space again puts it away.

const fields: ReadonlyArray<Property> = [{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] }]
const records: ReadonlyArray<Item> = [
	{ id: "a", prefix: "OPS-1", title: "Rotate the backup keys", note: "The old keys expire on Friday.", values: { status: "todo" } },
	{ id: "b", prefix: "OPS-2", title: "Trim the noisy alerts", summary: "", values: { status: "todo" } },
	{ id: "c", prefix: "OPS-3", title: "Move logs to cold storage", summary: "Logs older than a month go to the archive.", values: { status: "todo" } },
	{ id: "d", prefix: "OPS-4", title: "Name the runbooks", values: { status: "todo" } },
]

const empty = UiSchema.TaggedEnum({ Noop: {} })
const ListHost = Html.component({ name: "PeekCardList", props: Schema.Struct({}), model: Schema.Struct({}), message: empty }).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) => h.div.attrs({ style: "height:100%;display:flex;flex-direction:column" }).children(RecordList(h, { props: { label: "Chores", records, fields, peekButton: true }, onEmit: only({}) })),
})
const BoardHost = Html.component({ name: "PeekCardBoard", props: Schema.Struct({}), model: Schema.Struct({}), message: empty }).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) => Board(h, { props: { label: "Chores", records, fields, view: { groupBy: "status" } }, onEmit: only({}) }),
})

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

const card = () => document.querySelector<HTMLElement>("[role=dialog][aria-label]")

it("shows a list's focused row in a card that follows focus and leaves the keys with the list", async () => {
	const mounted = mount(ListHost, {}, { width: 900, height: 480 })
	dispose = mounted.dispose
	const grid = await find(mounted.root, "[role=treegrid]")
	;(await find(mounted.root, "[role=gridcell][tabindex='0']")).focus()
	await userEvent.keyboard(" ")
	await until(() => card()?.getAttribute("aria-label") === "Rotate the backup keys", "Space shows the row")
	expect(card()!.textContent).toContain("The old keys expire on Friday.")
	expect(grid.contains(document.activeElement)).toBe(true)
	await userEvent.keyboard("j")
	await until(() => card()?.getAttribute("aria-label") === "Trim the noisy alerts", "j moves the card with focus")
	expect(card()!.textContent).toContain("No description")
	// a summary shows in the card and stays out of the row
	await userEvent.keyboard("j")
	await until(() => card()?.textContent?.includes("Logs older than a month go to the archive.") === true, "the card shows the summary")
	expect(grid.textContent).not.toContain("Logs older than a month")
	// a row that carries no summary isn't known to have none
	await userEvent.keyboard("j")
	await until(() => card()?.getAttribute("aria-label") === "Name the runbooks", "j moves it to the last row")
	expect(card()!.textContent).not.toContain("No description")
	await userEvent.keyboard("k")
	await userEvent.keyboard("k")
	await until(() => card()?.getAttribute("aria-label") === "Trim the noisy alerts", "k moves it back")
	await userEvent.keyboard("{Escape}")
	await until(() => card() === null, "Escape puts it away")
	expect(document.activeElement?.closest("[role=row]")?.textContent).toContain("Trim the noisy alerts")
	await userEvent.keyboard("  ")
	await until(() => card() === null, "Space twice opens and puts it away")
})

it("shows a board's focused card in a card that follows the arrows", async () => {
	const mounted = mount(BoardHost, {}, { width: 900, height: 480 })
	dispose = mounted.dispose
	;(await find(mounted.root, "[data-card][tabindex='0']")).focus()
	await userEvent.keyboard(" ")
	await until(() => card()?.getAttribute("aria-label") === "Rotate the backup keys", "Space shows the card")
	expect(document.activeElement?.hasAttribute("data-card")).toBe(true)
	await userEvent.keyboard("{ArrowDown}")
	await until(() => card()?.getAttribute("aria-label") === "Trim the noisy alerts", "the arrow moves it")
	await userEvent.keyboard("{Escape}")
	await until(() => card() === null, "Escape puts it away")
})
