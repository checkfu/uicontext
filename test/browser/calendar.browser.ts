import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import type { Item, Property } from "../../src/domain/Record.ts"
import { Calendar } from "../../src/Calendar.ts"
import { find, mount, until } from "./harness.ts"

// K-CALENDAR moves between months itself: Previous, Today and Next, and PageUp and PageDown (with
// Shift for a year) ask the page for another month, and the page decides by passing `month` back.

const fields: ReadonlyArray<Property> = [{ key: "due", label: "Due", kind: "date" }]
const records: ReadonlyArray<Item> = [
	{ id: "a", title: "Ship the export fix", values: { due: "2026-12-08" } },
	{ id: "b", title: "Plan the offsite", values: { due: "2027-01-14" } },
]

const Message = UiSchema.TaggedEnum({ RequestedMonthCalendar: { month: Schema.String } })

const Host = Html.component({
	name: "CalendarHost",
	props: Schema.Struct({ refuse: Schema.Boolean }),
	model: Schema.Struct({ month: Schema.String, asked: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ month: "2026-12", asked: [] }),
	update: {
		// the page owns the month: it can take the request, or (here, when `refuse`) keep its own
		RequestedMonthCalendar: ($, { month }) =>
			$.evolve({ asked: (all) => [...all, month], month: (current) => ($.props.refuse ? current : month) }),
	},
	view: (h, model) =>
		h.div.attrs({ style: "height: 560px; display: flex; flex-direction: column" }).children(
			h.output.attrs({ id: "asked" }).children(model.asked.join(",")),
			Calendar(h, {
				props: { label: "Tasks", records, fields, month: model.month, today: "2026-12-03", locale: "en-US" },
				onEmit: {
					RequestedMonth: ({ month }) => Message.RequestedMonthCalendar({ month }),
					RequestedOpen: () => undefined,
					RequestedEdit: () => undefined,
					RequestedCreate: () => undefined,
				},
			}),
		),
})

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

const heading = (root: HTMLElement) => root.querySelector("h2")?.textContent
const button = (root: HTMLElement, name: string) =>
	Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(
		(b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name,
	)!

it("moves by month with Previous, Today and Next", async () => {
	const mounted = mount(Host, { refuse: false })
	dispose = mounted.dispose
	const { root } = mounted
	await find(root, "table")
	expect(heading(root)).toBe("December 2026")
	expect(button(root, "Next month").getAttribute("aria-keyshortcuts")).toBe("PageDown")

	await userEvent.click(button(root, "Next month"))
	await expect.poll(() => heading(root)).toBe("January 2027")
	expect(root.textContent).toContain("Plan the offsite")
	await userEvent.click(button(root, "Next month"))
	await expect.poll(() => heading(root)).toBe("February 2027")
	await userEvent.click(button(root, "Previous month"))
	await expect.poll(() => heading(root)).toBe("January 2027")
	await userEvent.click(button(root, "Today"))
	await expect.poll(() => heading(root)).toBe("December 2026")
	expect(root.querySelector("#asked")?.textContent).toBe("2027-01,2027-02,2027-01,2026-12")
	// Today on today's month asks for nothing
	await userEvent.click(button(root, "Today"))
	expect(root.querySelector("#asked")?.textContent).toBe("2027-01,2027-02,2027-01,2026-12")
})

it("pages with PageUp and PageDown, and by a year with Shift", async () => {
	const mounted = mount(Host, { refuse: false })
	dispose = mounted.dispose
	const { root } = mounted
	await find(root, "table")
	const chip = await find(root, 'button[aria-label="Ship the export fix"]')
	chip.focus()
	await until(() => document.activeElement === chip, "a record holds focus")
	await userEvent.keyboard("{PageDown}")
	await expect.poll(() => heading(root)).toBe("January 2027")
	button(root, "Next month").focus()
	await userEvent.keyboard("{PageUp}")
	await expect.poll(() => heading(root)).toBe("December 2026")
	await userEvent.keyboard("{Shift>}{PageUp}{/Shift}")
	await expect.poll(() => heading(root)).toBe("December 2025")
	await userEvent.keyboard("{Shift>}{PageDown}{/Shift}")
	await expect.poll(() => heading(root)).toBe("December 2026")
})

it("shows the month it's given: a page that keeps its month keeps the calendar there", async () => {
	const mounted = mount(Host, { refuse: true })
	dispose = mounted.dispose
	const { root } = mounted
	await find(root, "table")
	await userEvent.click(button(root, "Next month"))
	await expect.poll(() => root.querySelector("#asked")?.textContent).toBe("2027-01")
	expect(heading(root)).toBe("December 2026")
})

it("is one tab stop for its days, and arrow keys move between them", async () => {
	const mounted = mount(Calendar, { label: "Tasks", records, fields, month: "2026-12", today: "2026-12-03", locale: "en-US", create: "New task" })
	dispose = mounted.dispose
	const { root } = mounted
	await find(root, "table")
	const days = Array.from(root.querySelectorAll<HTMLButtonElement>("button[aria-label^='New task on']"))
	expect(days.filter((d) => d.tabIndex === 0).map((d) => d.getAttribute("aria-label"))).toEqual(["New task on Thursday, December 3, 2026"])
	button(root, "Next month").focus()
	await userEvent.keyboard("{Tab}")
	expect(document.activeElement?.getAttribute("aria-label")).toBe("New task on Thursday, December 3, 2026")
	await userEvent.keyboard("{ArrowDown}")
	await until(() => document.activeElement?.getAttribute("aria-label") === "New task on Thursday, December 10, 2026", "a week later")
	await userEvent.keyboard("{Home}")
	await until(() => document.activeElement?.getAttribute("aria-label") === "New task on Sunday, December 6, 2026", "the week's first day")
	expect(days.filter((d) => d.tabIndex === 0)).toHaveLength(1)
})

it("names a busy day's first few in the agenda, and the rest after its more", async () => {
	// 3,100 records in December, 100 a day
	const busy: ReadonlyArray<Item> = Array.from({ length: 3100 }, (_, i) => ({ id: `r${i}`, title: `Task ${i}`, values: { due: `2026-12-${String((i % 31) + 1).padStart(2, "0")}` } }))
	const Busy = Html.component({ name: "BusyCalendar", model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => h.div.attrs({ style: "width: 360px; height: 560px; display: flex; flex-direction: column" }).children(
			Calendar(h, {
				props: { label: "Tasks", records: busy, fields, month: "2026-12", today: "2026-12-03", locale: "en-US" },
				onEmit: { RequestedMonth: () => undefined, RequestedOpen: () => undefined, RequestedEdit: () => undefined, RequestedCreate: () => undefined },
			}),
		),
	})
	const mounted = mount(Busy, {}, { width: 360, height: 600 })
	dispose = mounted.dispose
	const root = mounted.root
	const agenda = await find(root, "ol")
	const named = () => agenda.querySelectorAll("li li a, li li button:not([aria-expanded])").length
	expect(named()).toBe(31 * 4)
	const more = agenda.querySelector<HTMLButtonElement>('button[aria-label="96 more on Thursday, December 3, 2026"]')!
	expect(more.textContent).toBe("96 more")
	await userEvent.click(more)
	await until(() => named() === 30 * 4 + 100, "the day names all 100")
})
