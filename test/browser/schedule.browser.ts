import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { Outcome } from "../../src/domain/Outcome.ts"
import { BookingDetails, BookingPage } from "../../src/schedule/Booking.ts"
import { expandEvents, moveOccurrence, ScheduleEvent } from "../../src/schedule/Events.ts"
import { TimeGrid } from "../../src/schedule/TimeGrid.ts"
import { find, mount, until } from "./harness.ts"

// The time grid and the booking page, driven by a real mouse and keyboard: a drag makes an event,
// moves one and changes its end; the keyboard makes one with no pointer at all; a visitor books a
// time and gets the confirmation.

let dispose = async () => {}
afterEach(() => dispose())

const NY = "America/New_York"
const at = (day: string, time: string) => new Date(`${day}T${time}:00-05:00`).toISOString()
const events: ReadonlyArray<ScheduleEvent> = [
	{ id: "review", title: "Design review", start: at("2026-12-07", "10:00"), end: at("2026-12-07", "11:00"), timeZone: NY, color: "purple" },
	{ id: "retro", title: "Retro", start: at("2026-12-08", "16:00"), end: at("2026-12-08", "16:45"), timeZone: NY, locked: "Owned by Sofía" },
]

const GridMessage = UiSchema.TaggedEnum({
	CreatedGrid: { start: Schema.String, end: Schema.String },
	ChangedGrid: { occurrence: Schema.String, start: Schema.String, end: Schema.String },
})

const time = (iso: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: NY }).format(new Date(iso))

const GridHost = Html.component({
	name: "GridHost",
	model: Schema.Struct({ events: Schema.Array(ScheduleEvent), said: Schema.String }),
	message: GridMessage,
}).make({
	init: () => ({ events, said: "" }),
	update: {
		CreatedGrid: ($, { start, end }) => $.evolve({ said: `created ${time(start)}–${time(end)}` }),
		ChangedGrid: ($, { occurrence, start, end }) => $.evolve({ events: (list) => moveOccurrence(list, occurrence, start, end), said: `changed ${occurrence} ${time(start)}–${time(end)}` }),
	},
	view: (h, model) =>
		h.div.attrs({ style: "display:flex;flex-direction:column;height:100%" }).children(
			h.output.children(model.said),
			TimeGrid(h, {
				props: { label: "Week", occurrences: expandEvents(model.events, "2026-12-01T00:00:00Z", "2026-12-20T00:00:00Z"), date: "2026-12-08", view: "week", timeZone: NY, now: "2026-12-08T15:20:00.000Z", weekStart: 1, locale: "en-US", scrollTo: 0 },
				onEmit: {
					RequestedCreate: ({ start, end }) => GridMessage.CreatedGrid({ start, end }),
					RequestedChange: ({ occurrence, start, end }) => GridMessage.ChangedGrid({ occurrence, start, end }),
					RequestedDate: () => undefined,
					RequestedView: () => undefined,
					RequestedOpen: () => undefined,
					RequestedDelete: () => undefined,
				},
			}),
		),
})

const said = (root: HTMLElement) => root.querySelector("output")?.textContent ?? ""

describe("time grid", () => {
	// tall enough for the whole day, so a column's middle is noon and on screen
	const start = () => {
		const mounted = mount(GridHost, {}, { width: 1100, height: 1400 })
		dispose = mounted.dispose
		return mounted.root
	}

	it("makes an event from a drag on empty time, snapped to 15 minutes", async () => {
		const root = start()
		await find(root, '[data-tg-day="5"]')
		// Saturday's middle is noon; an hour is 48px
		await commands.dragBy('[data-tg-day="5"]', 0, 48)
		await until(() => said(root).startsWith("created"), "the drag asks for an event")
		expect(said(root)).toBe("created 12:00 PM–1:15 PM")
	})

	it("moves an event by a drag and keeps its length, and changes its end from the bottom edge", async () => {
		const root = start()
		await find(root, '[data-tg-occurrence="review"]')
		await commands.dragBy('[data-tg-occurrence="review"]', 0, 96)
		await until(() => said(root).startsWith("changed"), "the move is asked for")
		expect(said(root)).toBe("changed review 12:00 PM–1:00 PM")
		await until(() => (root.querySelector('[data-tg-occurrence="review"]')?.textContent ?? "").includes("12:00 – 1:00 PM"), "the event shows its new time")
		await commands.dragBy('[data-tg-occurrence="review"] [data-tg-handle="end"]', 0, 24)
		await until(() => said(root) === "changed review 12:00 PM–1:30 PM", "the end moves half an hour")
	})

	it("leaves a locked event where it is", async () => {
		const root = start()
		await find(root, '[data-tg-occurrence="retro"]')
		await commands.dragBy('[data-tg-occurrence="retro"]', 0, 96)
		await new Promise((resolve) => setTimeout(resolve, 200))
		expect(said(root)).toBe("")
	})

	it("makes an event from the keyboard: arrows to a slot, Shift to lengthen, Enter", async () => {
		const root = start()
		const cursor = await find<HTMLElement>(root, "[data-tg-cursor]")
		cursor.focus()
		// the slot starts on today at 9:00, half an hour long
		expect(cursor.getAttribute("aria-label")).toBe("9:00 AM, 9:00 – 9:30 AM, Tuesday, December 8")
		await userEvent.keyboard("{ArrowRight}{ArrowDown}{ArrowDown}{Shift>}{ArrowDown}{ArrowDown}{/Shift}")
		await until(() => (document.activeElement?.getAttribute("aria-label") ?? "") === "9:30 AM, 9:30 – 10:30 AM, Wednesday, December 9", "the slot moves and grows")
		await userEvent.keyboard("{Enter}")
		await until(() => said(root) === "created 9:30 AM–10:30 AM", "Enter asks for the event")
	})

	it("lands on an event in the way, and moves it with Alt and an arrow", async () => {
		const root = start()
		const cursor = await find<HTMLElement>(root, "[data-tg-cursor]")
		cursor.focus()
		// Monday 10:00 is the review
		await userEvent.keyboard("{ArrowLeft}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}")
		await until(() => (document.activeElement?.getAttribute("data-tg-occurrence") ?? "") === "review", "the review takes the focus")
		await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}")
		await until(() => said(root) === "changed review 10:15 AM–11:15 AM", "Alt+Down moves it a step")
		expect(document.activeElement?.getAttribute("data-tg-occurrence")).toBe("review")
	})
})

const ViewsHost = Html.component({ name: "ViewsHost", model: Schema.Struct({}), message: GridMessage }).make({
	init: () => ({}),
	update: { CreatedGrid: ($) => $.model, ChangedGrid: ($) => $.model },
	view: (h) =>
		h.div.attrs({ style: "display:flex;flex-direction:column;height:100%" }).children(
			TimeGrid(h, {
				// the now line crosses the review, which runs 10:00 to 11:00 on the 7th
				props: { label: "Week", views: ["day", "week"], occurrences: expandEvents(events, "2026-12-01T00:00:00Z", "2026-12-20T00:00:00Z"), date: "2026-12-07", view: "week", timeZone: NY, now: at("2026-12-07", "10:20"), weekStart: 1, locale: "en-US", scrollTo: 0 },
				onEmit: {
					RequestedCreate: () => undefined,
					RequestedChange: () => undefined,
					RequestedDate: () => undefined,
					RequestedView: () => undefined,
					RequestedOpen: () => undefined,
					RequestedDelete: () => undefined,
				},
			}),
		),
})

describe("time grid views and now line", () => {
	it("offers only the spans it's given, and draws the now line beneath events", async () => {
		const mounted = mount(ViewsHost, {}, { width: 1100, height: 1400 })
		dispose = mounted.dispose
		const review = await find<HTMLElement>(mounted.root, '[data-tg-occurrence="review"]')
		const radios = [...mounted.root.querySelectorAll('[role="radio"]')].map((r) => r.textContent)
		expect(radios).toEqual(["Day", "Week"])
		const line = mounted.root.querySelector("[data-tg-now]")
		const z = (el: Element | null | undefined) => Number(el === null || el === undefined ? NaN : getComputedStyle(el).zIndex)
		expect(z(line)).toBeLessThan(z(review))
	})
})

const BookMessage = UiSchema.TaggedEnum({
	RequestedBooking: { request: Schema.String, start: Schema.String, end: Schema.String, duration: Schema.Int, timeZone: Schema.String, details: BookingDetails },
})

const BookHost = Html.component({ name: "BookHost", model: Schema.Struct({ outcome: Schema.NullOr(Outcome), said: Schema.String }), message: BookMessage }).make({
	init: () => ({ outcome: null, said: "" }),
	update: {
		RequestedBooking: ($, { request, start, timeZone, details }) =>
			$.evolve({ outcome: { _tag: "Accepted", request }, said: `${details.name} ${details.email} ${start} ${timeZone}` }),
	},
	view: (h, model) =>
		h.div.children(
			h.output.children(model.said),
			BookingPage(h, {
				props: {
					host: { id: "maya", name: "Maya Okafor" },
					eventType: { id: "intro", title: "Intro call", durations: [30], location: "Video call" },
					availability: { timeZone: NY, weekly: [[], [{ start: 540, end: 720 }], [{ start: 540, end: 720 }], [{ start: 540, end: 720 }], [{ start: 540, end: 720 }], [{ start: 540, end: 720 }], []], overrides: [], bufferBefore: 0, bufferAfter: 0, minimumNotice: 0 },
					busy: [{ start: at("2026-12-09", "09:00"), end: at("2026-12-09", "10:00") }],
					now: "2026-12-08T20:00:00.000Z",
					initialTimeZone: "Europe/London",
					outcome: model.outcome,
					locale: "en-US",
				},
				onEmit: { RequestedBooking: (b) => BookMessage.RequestedBooking(b) },
			}),
		),
})

describe("booking page", () => {
	it("books a time in the visitor's zone, checks the form first, and confirms", async () => {
		const mounted = mount(BookHost, {}, { width: 1000, height: 900 })
		dispose = mounted.dispose
		const root = mounted.root
		const day = await find<HTMLButtonElement>(root, 'table button[aria-label^="Wednesday, December 9"]')
		// 9:00–12:00 in New York, less the busy hour: 15:00 to 16:30 in London
		expect(day.getAttribute("aria-label")).toBe("Wednesday, December 9, 4 times")
		await userEvent.click(day)
		const slots = await find(root, '[role="region"] ul')
		await until(() => slots.textContent === "3:00 PM3:30 PM4:00 PM4:30 PM", "the times show in London's clock")
		// a day the host is busy or off isn't offered
		expect(root.querySelector('table button[aria-label^="Saturday, December 12"]')?.getAttribute("aria-disabled")).toBe("true")
		await userEvent.click([...slots.querySelectorAll("button")][1]!)
		const submit = await find<HTMLButtonElement>(root, 'button[type="submit"]')
		await userEvent.click(submit)
		await until(() => (root.textContent ?? "").includes("Add your name."), "an empty form says what's missing")
		await userEvent.type(await find(root, "#booking-name"), "Lena Fischer")
		await userEvent.type(await find(root, "#booking-email"), "lena@fischer.example")
		await userEvent.click(submit)
		await until(() => (root.textContent ?? "").includes("You're booked"), "the confirmation shows")
		expect(said(root)).toBe(`Lena Fischer lena@fischer.example ${at("2026-12-09", "10:30")} Europe/London`)
		expect(root.textContent).toContain("Wednesday, December 9 · 3:30 – 4:00 PM")
	})
})
