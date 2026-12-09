import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { ChannelSidebar, SidebarSection } from "../../src/ChannelSidebar.ts"
import { find, mount, until } from "./harness.ts"

// ChannelSidebar with 600 channels: it draws the rows near the view, the open one comes into view as
// Alt+Shift+Down jumps to the next unread one far below, and rows still move by drag (with the list
// scrolling at its edge) and by Alt+Shift+Up and Down.

const channels = (): SidebarSection => ({
	id: "channels",
	label: "Channels",
	rows: Array.from({ length: 600 }, (_, i) => ({
		id: `ch-${i}`, name: `team-${i}`, kind: "public" as const, href: `#ch-${i}`, ...(i === 450 ? { unread: true, mentions: 2 } : {}),
	})),
})

const Model = Schema.Struct({ current: Schema.String, sections: Schema.Array(SidebarSection), moves: Schema.Number })
const Message = UiSchema.TaggedEnum({
	Opened: { row: Schema.String },
	Moved: { row: Schema.String, section: Schema.String, index: Schema.Number },
})

const Host = Html.component({ name: "ChannelSidebarLongHost", model: Model, message: Message }).make({
	init: () => ({ current: "ch-0", sections: [channels()], moves: 0 }),
	update: {
		Opened: ($, { row }) => $.evolve({ current: row }),
		Moved: ($, { row, section, index }) => {
			const rows = ($.model.sections.find((s) => s.id === section)?.rows ?? []).filter((r) => r.id !== row)
			const moved = $.model.sections[0]!.rows.find((r) => r.id === row)!
			return $.evolve({ sections: [{ ...channels(), rows: [...rows.slice(0, index), moved, ...rows.slice(index)] }], moves: $.model.moves + 1 })
		},
	},
	view: (h, model) =>
		h.div.attrs({ "data-scroller": "", style: "height: 400px; overflow-y: auto" }).children(
			h.output.attrs({ "data-moves": String(model.moves) }),
			ChannelSidebar(h, {
				props: { label: "Conversations", sections: model.sections, current: model.current, unreadsFilter: false, movable: true },
				onEmit: {
					RequestedOpen: ({ row }) => Message.Opened({ row }),
					RequestedMove: (move) => Message.Moved(move),
					RequestedToggleSection: () => undefined,
					RequestedUnreadsOnly: () => undefined,
				},
			}),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const rowsDrawn = (root: HTMLElement) => root.querySelectorAll("li[data-drag-item]").length
const order = (root: HTMLElement) => [...root.querySelectorAll("li[data-drag-item]")].map((li) => li.getAttribute("data-drag-item"))
const inView = (root: HTMLElement, selector: string) => {
	const el = root.querySelector(selector)
	const box = root.querySelector("[data-scroller]")!.getBoundingClientRect()
	if (el === null) return false
	const r = el.getBoundingClientRect()
	return r.top >= box.top - 1 && r.bottom <= box.bottom + 1
}

it("draws the rows near the view of 600, and says where each is in the whole list", async () => {
	const mounted = mount(Host, {}, { width: 280, height: 400 })
	dispose = mounted.dispose
	const first = await find(mounted.root, "li[data-drag-item='ch-0']")
	await until(() => rowsDrawn(mounted.root) < 80, "a window of rows")
	expect(first.getAttribute("aria-setsize")).toBe("600")
	expect(first.getAttribute("aria-posinset")).toBe("1")
	// the list keeps the height of all 600
	const scroller = mounted.root.querySelector<HTMLElement>("[data-scroller]")!
	expect(scroller.scrollHeight).toBeGreaterThan(600 * 25)
	scroller.scrollTop = scroller.scrollHeight
	await find(mounted.root, "li[data-drag-item='ch-599']")
	expect(rowsDrawn(mounted.root)).toBeLessThan(80)
})

it("jumps to the next unread row far below and brings it into view", async () => {
	const mounted = mount(Host, {}, { width: 280, height: 400 })
	dispose = mounted.dispose
	await find(mounted.root, "li[data-drag-item='ch-0']")
	await userEvent.keyboard("{Alt>}{Shift>}{ArrowDown}{/Shift}{/Alt}")
	await until(() => inView(mounted.root, "a[aria-current=page][href='#ch-450']"), "#team-450 open and in view")
})

it("moves a focused row with Alt+Shift+Down, and keeps it focused", async () => {
	const mounted = mount(Host, {}, { width: 280, height: 400 })
	dispose = mounted.dispose
	const link = await find(mounted.root, "a[href='#ch-1']")
	link.focus()
	await userEvent.keyboard("{Alt>}{Shift>}{ArrowDown}{/Shift}{/Alt}")
	await until(() => order(mounted.root).slice(0, 3).join() === "ch-0,ch-2,ch-1", "ch-1 one place down")
	expect(document.activeElement?.getAttribute("href")).toBe("#ch-1")
})

it("drags a row past the rows drawn: the list scrolls at its edge and the row lands far below", async () => {
	const mounted = mount(Host, {}, { width: 280, height: 400 })
	dispose = mounted.dispose
	const row = await find(mounted.root, "li[data-drag-item='ch-2']")
	const scroller = mounted.root.querySelector<HTMLElement>("[data-scroller]")!
	const toEdge = scroller.getBoundingClientRect().bottom - row.getBoundingClientRect().top - 12
	await commands.dragBy("li[data-drag-item='ch-2']", 0, toEdge, 1500)
	await until(() => mounted.root.querySelector("[data-moves='1']") !== null, "the row moved")
	// it landed among rows that weren't drawn when the drag began
	expect(Number(mounted.root.querySelector("li[data-drag-item='ch-2']")!.getAttribute("aria-posinset"))).toBeGreaterThan(60)
})
