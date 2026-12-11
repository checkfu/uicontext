import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import type { Item, Property } from "../../src/domain/Record.ts"
import { Edit } from "../../src/domain/RecordQuery.ts"
import { only } from "../../src/Emit.ts"
import { Board } from "../../src/Board.ts"
import { RecordList } from "../../src/RecordList.ts"
import { find, mount, until } from "./harness.ts"

// Lists and boards with a right-click menu: their keys still work on a row or card, Shift+F10 opens
// the menu there, a right click's menu opens under a resting pointer without lighting the entry it
// lands on, and on a phone-wide screen the selection bar keeps to one line.

const choice = (key: string, label: string): Property => ({ key, label, kind: "select", options: [{ value: "a", label: "First" }, { value: "b", label: "Second" }] })
const fields: ReadonlyArray<Property> = [choice("status", "Status"), choice("priority", "Priority"), choice("assignee", "Assignee")]
const records: ReadonlyArray<Item> = Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, title: `Row ${i}`, values: { status: "a", priority: "a", assignee: "a" } }))

const HostMessage = UiSchema.TaggedEnum({ RequestedEdit: Edit.fields })

const Host = Html.component({
	name: "NarrowListHost",
	props: Schema.Struct({}),
	model: Schema.Struct({ asked: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ asked: [] }),
	update: { RequestedEdit: ($, { item, key, value }) => $.evolve({ asked: [...$.model.asked, `${item}.${key}=${String(value)}`] }) },
	view: (h, model) =>
		h.div.attrs({ style: "height:100%;display:flex;flex-direction:column" }).children(
			h.output.attrs({ "data-asked": model.asked.join(";") }),
			RecordList(h, {
				props: {
					label: "Issues",
					records,
					fields,
					selectable: true,
					shortcuts: [{ key: "s", field: "status" }, { key: "p", field: "priority" }, { key: "a", field: "assignee" }],
					noun: { one: "issue", other: "issues" },
					actions: [{ id: "archive", label: "Put away" }, { id: "trash", label: "Move to trash", tone: "danger" }],
					menu: { entries: [{ _tag: "Item", value: "copy", label: "Copy link" }] },
				},
				onEmit: only({ RequestedEdit: (e) => HostMessage.RequestedEdit(e) }),
			}),
		),
})

const BoardHost = Html.component({ name: "MenuBoardHost", props: Schema.Struct({}), model: Schema.Struct({}), message: UiSchema.TaggedEnum({ Noop: {} }) }).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) =>
		Board(h, {
			props: { label: "Issues", records, fields, view: { groupBy: "status" }, selectable: true, shortcuts: [{ key: "p", field: "priority" }], menu: { entries: [{ _tag: "Item", value: "copy", label: "Copy link" }] } },
			onEmit: only({}),
		}),
})

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

const frames = (n: number) => new Promise<void>((resolve) => {
	const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)))
	step(n)
})

it("opens a right click's menu without lighting the entry under the resting pointer", async () => {
	const mounted = mount(Host, {}, { width: 360, height: 520 })
	dispose = mounted.dispose
	const row = (await find(mounted.root, "[role=gridcell][tabindex='0']")).closest<HTMLElement>("[role=row]")!
	const box = row.getBoundingClientRect()
	const at = { bubbles: true, composed: true, clientX: Math.round(box.left + 20), clientY: Math.round(box.top + 10) }
	row.dispatchEvent(new PointerEvent("pointermove", at))
	row.dispatchEvent(new MouseEvent("contextmenu", { ...at, cancelable: true, button: 2 }))
	const first = await find(document, "[data-menu-popup] [data-menu-item]")
	// the browser reports the pointer entering the entry that opened under it, though it never moved
	first.dispatchEvent(new PointerEvent("pointerenter", at))
	first.dispatchEvent(new MouseEvent("mouseenter", at))
	await frames(2)
	expect(document.querySelector("[data-menu-item][data-highlighted]")).toBeNull()
	await userEvent.keyboard("{ArrowDown}")
	await until(() => document.querySelector("[data-menu-item][data-highlighted]") !== null, "keys still move the highlight")
	await userEvent.keyboard("{Escape}")
})

it("keeps the selection bar to one line on a narrow list", async () => {
	const mounted = mount(Host, {}, { width: 360, height: 520 })
	dispose = mounted.dispose
	;(await find(mounted.root, "[role=gridcell][tabindex='0']")).focus()
	await userEvent.keyboard("xjx")
	const bar = await find(mounted.root, "[role=toolbar]")
	const buttons = [...bar.querySelectorAll("button")]
	expect(buttons.length).toBeGreaterThanOrEqual(2)
	expect(new Set(buttons.map((b) => b.offsetTop)).size).toBe(1)
	expect(bar.clientWidth).toBeLessThanOrEqual(360)
})

it("opens a row's menu with Shift+F10", async () => {
	const mounted = mount(Host, {}, { width: 360, height: 520 })
	dispose = mounted.dispose
	;(await find(mounted.root, "[role=gridcell][tabindex='0']")).focus()
	await userEvent.keyboard("{Shift>}{F10}{/Shift}")
	await find(document, "[data-menu-item=copy]")
	await userEvent.keyboard("{Escape}")
})

it("selects cards with x on a board whose cards open a menu", async () => {
	const mounted = mount(BoardHost, {}, { width: 900, height: 520 })
	dispose = mounted.dispose
	const card = await find(mounted.root, "[data-card][tabindex='0']")
	card.focus()
	await userEvent.keyboard("x")
	await until(() => mounted.root.querySelector("[data-card][data-selected=true]") !== null, "x selects the card")
	await find(mounted.root, "[role=toolbar]")
})
