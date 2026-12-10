import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { DateField } from "../../src/DateField.ts"
import { DatePicker } from "../../src/DatePicker.ts"
import { DateRange } from "../../src/dates/DateMath.ts"
import { DateRangePicker } from "../../src/DateRangePicker.ts"
import { TimePicker } from "../../src/TimePicker.ts"
import { find, mount, until } from "./harness.ts"

// The date and time inputs, driven by real keys and clicks: segments typed and stepped, the
// calendar walked with the keyboard, a range picked with the pointer and with keys, and times typed
// the way people write them. Each host shows the value it holds, so the tests read what the app got.

const today = "2026-12-02"

const Message = UiSchema.TaggedEnum({
	PickedDay: { value: Schema.NullOr(Schema.String) },
	PickedRange: { value: DateRange, compare: Schema.Boolean },
	PickedTime: { value: Schema.NullOr(Schema.String) },
})

const Host = Html.component({
	name: "DatesHost",
	props: Schema.Struct({ dir: Schema.String }),
	model: Schema.Struct({ day: Schema.NullOr(Schema.String), range: Schema.NullOr(DateRange), compare: Schema.Boolean, time: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ day: "2026-12-11", range: { start: "2026-11-26", end: today }, compare: false, time: "09:00" }),
	update: {
		PickedDay: ($, { value }) => $.evolve({ day: value }),
		PickedRange: ($, { value, compare }) => $.evolve({ range: value, compare }),
		PickedTime: ($, { value }) => $.evolve({ time: value }),
	},
	view: (h, model) =>
		h.div.attrs({ dir: h.props.dir, style: "display: grid; gap: 24px; width: 640px" }).children(
			h.output.attrs({ id: "day" }).children(model.day ?? "none"),
			h.output.attrs({ id: "range" }).children(model.range === null ? "none" : `${model.range.start}/${model.range.end}${model.compare ? " compare" : ""}`),
			h.output.attrs({ id: "time" }).children(model.time ?? "none"),
			DatePicker(h, {
				props: { label: "Due date", value: model.day, today, locale: "en-US", min: "2026-01-01", unavailable: { weekdays: [0, 6] } },
				onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => Message.PickedDay({ value }) },
			}),
			DateRangePicker(h, {
				props: { label: "Period", value: model.range, today, locale: "en-US", max: today, offerCompare: true, compare: model.compare },
				onEmit: { RequestedChange: ({ value, compare }) => Message.PickedRange({ value, compare: compare !== null }) },
			}),
			TimePicker(h, {
				props: { label: "Start", value: model.time, locale: "en-US", step: 30 },
				onEmit: { RequestedChange: ({ value }) => Message.PickedTime({ value }) },
			}),
			DateField(h, {
				props: { label: "Ship date", id: "ship", value: null, locale: "de-DE", today },
				onEmit: { Committed: () => undefined, RequestedOpen: () => undefined },
			}),
		),
})

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

const text = (root: HTMLElement, id: string) => root.querySelector(`#${id}`)?.textContent
const segments = (root: HTMLElement, field: string) =>
	Array.from(root.querySelectorAll<HTMLInputElement>(`[data-field-control="${field}"] input`)).map((i) => i.value || i.placeholder).join(" ")
const focusedLabel = () => document.activeElement?.getAttribute("aria-label")

it("types a date part by part, steps a part, and refuses a weekend", async () => {
	const mounted = mount(Host, { dir: "ltr" })
	dispose = mounted.dispose
	const { root } = mounted
	const month = await find<HTMLInputElement>(root, '[data-field-control="date-due-date"] input[data-segment="month"]')
	await userEvent.click(month)
	await userEvent.keyboard("01152027")
	await expect.poll(() => text(root, "day")).toBe("2027-01-15")
	expect(document.activeElement?.getAttribute("data-segment")).toBe("year")
	// the day part steps up; the 16th is a Saturday, so the field says why and the value stays
	const day = root.querySelector<HTMLInputElement>('[data-field-control="date-due-date"] input[data-segment="day"]')!
	day.focus()
	await userEvent.keyboard("{ArrowUp}")
	await expect.poll(() => root.querySelector("#date-due-date-message")?.textContent).toBe("Weekends aren't available. Pick a weekday.")
	expect(text(root, "day")).toBe("2027-01-15")
	await userEvent.keyboard("{ArrowUp}{ArrowUp}")
	await expect.poll(() => text(root, "day")).toBe("2027-01-18")
	expect(root.querySelector("#date-due-date-message")?.textContent).toBe("")
	// Backspace empties the part; leaving the field with a part missing says what to do
	await userEvent.keyboard("{Backspace}")
	await userEvent.click(root.querySelector("#time")!)
	await expect.poll(() => root.querySelector("#date-due-date-message")?.textContent).toBe("Enter a full date, like mm/dd/yyyy.")
	expect(text(root, "day")).toBe("2027-01-18")
})

it("follows the locale's order: day first and a dot in German", async () => {
	const mounted = mount(Host, { dir: "ltr" })
	dispose = mounted.dispose
	const { root } = mounted
	const first = await find<HTMLInputElement>(root, "#ship-first")
	expect(first.getAttribute("data-segment")).toBe("day")
	await userEvent.click(first)
	await userEvent.keyboard("2902202")
	await expect.poll(() => segments(root, "ship")).toBe("29 02 202")
	await userEvent.keyboard("7")
	// 2027 has no February 29; the month is named in the reader's language
	await expect.poll(() => root.querySelector("#ship-message")?.textContent).toBe("Februar 2027 has 28 days.")
})

it("walks the calendar with the keyboard and picks with Enter", async () => {
	const mounted = mount(Host, { dir: "ltr" })
	dispose = mounted.dispose
	const { root } = mounted
	const month = await find<HTMLInputElement>(root, '[data-field-control="date-due-date"] input[data-segment="month"]')
	month.focus()
	await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}")
	await until(() => focusedLabel() === "Friday, December 11, 2026", "the calendar focuses the value")
	await userEvent.keyboard("{ArrowRight}")
	await until(() => focusedLabel() === "Saturday, December 12, 2026", "a day later")
	await userEvent.keyboard("{PageDown}")
	await until(() => focusedLabel() === "Tuesday, January 12, 2027", "a month later")
	await userEvent.keyboard("{Shift>}{PageDown}{/Shift}")
	await until(() => focusedLabel() === "Wednesday, January 12, 2028", "a year later")
	await userEvent.keyboard("{Home}")
	await until(() => focusedLabel() === "Sunday, January 9, 2028", "the week's first day (Sunday in the US)")
	// Sunday is off: Enter does nothing
	await userEvent.keyboard("{Enter}")
	expect(text(root, "day")).toBe("2026-12-11")
	await userEvent.keyboard("{ArrowRight}{Enter}")
	await expect.poll(() => text(root, "day")).toBe("2028-01-10")
	const popover = root.querySelector("#date-due-date-calendar")!
	await until(() => !popover.matches(":popover-open"), "picking closes the calendar")
})

it("takes typed words in the calendar's box", async () => {
	const mounted = mount(Host, { dir: "ltr" })
	dispose = mounted.dispose
	const { root } = mounted
	const trigger = await find<HTMLButtonElement>(root, '[data-field-control="date-due-date"] button[popovertarget]')
	await userEvent.click(trigger)
	const box = await find<HTMLInputElement>(root, '#date-due-date-calendar input[aria-label="Type a date"]')
	await userEvent.click(box)
	await userEvent.keyboard("next fri")
	await expect.poll(() => root.querySelector("#date-due-date-typed")?.textContent).toContain("Friday, December 11, 2026")
	await userEvent.clear(box)
	await userEvent.keyboard("in 2 weeks{Enter}")
	await expect.poll(() => text(root, "day")).toBe("2026-12-16")
})

it("moves the opposite way through the calendar on a right-to-left page", async () => {
	const mounted = mount(Host, { dir: "rtl" })
	dispose = mounted.dispose
	const { root } = mounted
	const trigger = await find<HTMLButtonElement>(root, '[data-field-control="date-due-date"] button[popovertarget]')
	await userEvent.click(trigger)
	await until(() => focusedLabel() === "Friday, December 11, 2026", "the calendar focuses the value")
	await userEvent.keyboard("{ArrowLeft}")
	await until(() => focusedLabel() === "Saturday, December 12, 2026", "ArrowLeft is the next day")
})

it("picks a range with the pointer, then with the keyboard, and applies it", async () => {
	const mounted = mount(Host, { dir: "ltr" })
	dispose = mounted.dispose
	const { root } = mounted
	const button = await find<HTMLButtonElement>(root, '[data-field-control="range-period"]')
	expect(button.textContent).toContain("Last 7 days")
	await userEvent.click(button)
	const popover = await find<HTMLElement>(root, "#range-period-popover")
	const day = (label: string) => Array.from(popover.querySelectorAll<HTMLButtonElement>(`tbody button[aria-label="${label}"]`)).find((b) => getComputedStyle(b).visibility !== "hidden")!
	await until(() => day("Tuesday, November 10, 2026") !== undefined, "November shows")
	await userEvent.click(day("Tuesday, November 10, 2026"))
	await userEvent.hover(day("Friday, November 20, 2026"))
	await until(() => popover.querySelectorAll("tbody button[data-in-range]").length === 11, "the preview follows the pointer")
	await userEvent.click(day("Friday, November 20, 2026"))
	// the calendar's range waits for Apply, so a dashboard loads once
	expect(text(root, "range")).toBe("2026-11-26/2026-12-02")
	await userEvent.click(Array.from(popover.querySelectorAll("button")).find((b) => b.textContent === "Apply")!)
	await expect.poll(() => text(root, "range")).toBe("2026-11-10/2026-11-20")

	await userEvent.click(button)
	await until(() => focusedLabel() === "Tuesday, November 10, 2026", "the calendar focuses the start")
	await userEvent.keyboard("{Enter}{ArrowDown}{ArrowRight}")
	await until(() => popover.querySelectorAll("tbody button[data-in-range]").length === 9, "the preview follows the keys")
	await userEvent.keyboard("{Enter}")
	await userEvent.click(Array.from(popover.querySelectorAll("label")).find((l) => l.textContent?.startsWith("Compare"))!)
	await userEvent.click(Array.from(popover.querySelectorAll("button")).find((b) => b.textContent === "Apply")!)
	await expect.poll(() => text(root, "range")).toBe("2026-11-10/2026-11-18 compare")

	// a preset applies at once
	await userEvent.click(button)
	await userEvent.click(Array.from(popover.querySelectorAll("button")).find((b) => b.textContent === "Last month")!)
	await expect.poll(() => text(root, "range")).toBe("2026-11-01/2026-11-30 compare")
})

it("reads times the way people type them", async () => {
	const mounted = mount(Host, { dir: "ltr" })
	dispose = mounted.dispose
	const { root } = mounted
	const input = await find<HTMLInputElement>(root, "#time-start-input")
	await userEvent.tripleClick(input)
	await userEvent.keyboard("930p{Enter}")
	await expect.poll(() => text(root, "time")).toBe("21:30")
	await expect.poll(() => input.value).toBe("9:30 PM")
	await userEvent.tripleClick(input)
	await userEvent.keyboard("7:15{Tab}")
	await expect.poll(() => text(root, "time")).toBe("07:15")
	await userEvent.tripleClick(input)
	await userEvent.keyboard("half past{Tab}")
	await expect.poll(() => root.querySelector("#time-start-message")?.textContent).toContain("isn't a time")
	expect(text(root, "time")).toBe("07:15")
})
