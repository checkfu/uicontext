import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Story, TestHost } from "@effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Calendar, CalendarEvents, CalendarMessage, type CalendarProps, monthOf, shiftMonth, weeksOf } from "../src/kit/Calendar.ts"
import { Gallery, GalleryEvents, GalleryMessage, type GalleryProps } from "../src/kit/Gallery.ts"
import type { Item, Property } from "../src/kit/Property.ts"
import { agentPage, renderHtml, run } from "./kitHarness.ts"

// K-GALLERY and K-CALENDAR: records as cards, and records on a month of days.

const properties: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "To do" }] },
	{ key: "due", label: "Due", kind: "date" },
	{ key: "cover", label: "Cover", kind: "text" },
]
const items: ReadonlyArray<Item> = [
	{ id: "r1", title: "Launch plan", href: "/r/r1", values: { status: "todo", due: "2026-12-03", cover: "/a.png" } },
	{ id: "r2", title: "", values: { status: "todo", due: "2026-12-03T10:00:00Z" } },
	{ id: "r3", title: "Retro", href: "/r/r3", values: { due: "2027-01-02" } },
	{ id: "r4", title: "No date", href: "/r/r4", values: {} },
]

const gallery: GalleryProps = { label: "Projects", items, properties, cover: "cover" }
const calendar: CalendarProps = {
	label: "Tasks",
	items,
	properties,
	month: "2026-12",
	today: "2026-12-03",
	locale: "en-US",
	links: { previous: "?month=2026-11", next: "?month=2027-01", today: "?month=2026-12" },
}

describe("K-GALLERY", () => {
	it("renders independently focusable record actions and URL fields", async () => {
		const html = await renderHtml(Gallery, {
			...gallery,
			items: items.map((item) => ({ ...item, values: { ...item.values, web: "https://example.test" } })),
			properties: [{ key: "web", label: "Website", kind: "url" }],
		})
		expect(html).toMatch(/<a href="\/r\/r1"[^>]*>[^<]*<\/a>.*<a href="https:\/\/example.test"/u)
		expect(html).toMatch(/<button type="button"[^>]*>[^<]*<\/button>.*<a href="https:\/\/example.test"/u)
		expect(html).not.toContain('tabindex="-1"')
	})

	it("renders a list of cards: links where records have one, a cover, and the first fields", async () => {
		const html = await renderHtml(Gallery, gallery)
		expect(html).toMatch(/<ul [^>]*aria-label="Projects"/u)
		expect(html).toMatch(/<a href="\/r\/r1"/u)
		expect(html).toMatch(/<img [^>]*src="\/a.png"/u)
		expect(html).toContain("Unnamed record")
		expect(html).toContain("To do")
		// a record without a link is a button that asks to open it
		expect(html).toMatch(/<button type="button"[^>]*>.*Unnamed record/u)
		// the cover field isn't shown as a field too
		expect(html).not.toContain(">Cover<")
	})

	it("opens a record it has, by id", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(Gallery, gallery), (s) => {
					s.send(GalleryMessage.ActivatedRecord({ item: "r2" })).emitted(GalleryEvents.RequestedOpen({ item: "r2" }))
					s.send(GalleryMessage.ActivatedRecord({ item: "nope" })).check((c) => expect(c.emitted).toHaveLength(0))
				}),
			),
		))

	it("says when there's nothing, in the app's words", async () => {
		const html = await renderHtml(Gallery, { ...gallery, items: [], empty: { title: "No projects", hint: "Add one." } })
		expect(html).toContain("No projects")
		expect(html).toContain("Add one.")
	})
})

describe("K-CALENDAR", () => {
	it("reads months and lays out whole weeks from the week's first day", () => {
		expect(monthOf("2026-12")).toBe("2026-12")
		expect(monthOf("2026-13", new Date(2026, 4, 9))).toBe("2026-05")
		expect(shiftMonth("2026-12", 1)).toBe("2027-01")
		expect(shiftMonth("2026-01", -1)).toBe("2025-12")
		// December 2026 starts on a Tuesday
		const sunday = weeksOf("2026-12")
		expect(sunday[0]![0]).toBe("2026-11-29")
		expect(sunday.at(-1)!.at(-1)).toBe("2027-01-02")
		expect(sunday).toHaveLength(5)
		expect(weeksOf("2026-12", 1)[0]![0]).toBe("2026-11-30")
	})

	it("renders a native table with weekday headers, today marked, and records on their days", async () => {
		const html = await renderHtml(Calendar, calendar)
		expect(html).toContain("December 2026")
		expect(html).toMatch(/<table [^>]*aria-labelledby=/u)
		expect(html).toMatch(/<th scope="col" abbr="Sunday"[^>]*>Sun<\/th>/u)
		expect(html).toMatch(/<time datetime="2026-12-03" aria-label="Thursday, December 3, 2026" aria-current="date"/u)
		expect(html).toMatch(/<a href="\/r\/r1"[^>]*>Launch plan<\/a>/u)
		// a date with a time sits on its day; a record from the trailing week shows there
		expect(html).toContain("Unnamed record")
		expect(html).toContain("Retro")
		expect(html).toMatch(/<a href="\?month=2026-11" aria-label="Previous month"/u)
	})

	it("never reads the clock while rendering: today comes from props, or after hydration", async () => {
		const { today: _today, ...withoutToday } = calendar
		const html = await renderHtml(Calendar, withoutToday)
		expect(html).toContain("December 2026")
		expect(html).not.toContain("aria-current")
		await Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(Calendar, withoutToday), (s) => {
					s.send(CalendarMessage.CompletedReadToday({ today: "2026-12-03" })).check((c) =>
						expect(c.model.today).toBe("2026-12-03"),
					)
				}),
			),
		)
	})

	it("says when there's no date field to place records on", async () => {
		const html = await renderHtml(Calendar, { ...calendar, properties: properties.filter((p) => p.kind !== "date") })
		expect(html).toContain("No date field")
	})

	it("opens records and asks for well-formed months only", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(Calendar, calendar), (s) => {
					s.send(CalendarMessage.ActivatedRecord({ item: "r1" })).emitted(CalendarEvents.RequestedOpen({ item: "r1" }))
					s.send(CalendarMessage.ChoseMonth({ month: "2027-01" })).emitted(
						CalendarEvents.RequestedMonth({ month: "2027-01" }),
					)
					s.send(CalendarMessage.ChoseMonth({ month: "January" })).check((c) => expect(c.emitted).toHaveLength(0))
					s.send(CalendarMessage.ChoseMonth({ month: "2026-12" })).check((c) => expect(c.emitted).toHaveLength(0))
				}),
			),
		))
})

// A database page with both views, as an app wires them: the month is the page's.
const PageMessage = UiSchema.TaggedEnum({
	Opened: { item: Schema.String },
	Moved: { month: Schema.String },
})
const Page = Html.component({
	name: "Page",
	model: Schema.Struct({ month: Schema.String, opened: Schema.NullOr(Schema.String) }),
	message: PageMessage,
}).make({
	init: () => ({ month: "2026-12", opened: null }),
	update: {
		Opened: ($, { item }) => $.evolve({ opened: item }),
		Moved: ($, { month }) => $.evolve({ month }),
	},
	view: (h, model) =>
		h.div.children(
			Gallery(h, {
				props: gallery,
				onEmit: { RequestedOpen: ({ item }) => PageMessage.Opened({ item }) },
			}),
			Calendar(h, {
				props: { ...calendar, month: model.month },
				onEmit: {
					RequestedOpen: ({ item }) => PageMessage.Opened({ item }),
					RequestedMonth: ({ month }) => PageMessage.Moved({ month }),
				},
			}),
			h.output.children(`opened=${model.opened ?? "-"}`),
		),
})

describe("K-GALLERY and K-CALENDAR's agent contracts", () => {
	it("show the cards and the month's records, open one, and move the month", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["Gallery.*", "Calendar.*"])
				const snapshot = yield* page.snapshot()
				expect(snapshot.components).toMatchObject([
					{
						id: "gallery:Projects",
						state: { records: 4, more: 0, shown: [{ id: "r1", title: "Launch plan", values: { status: "To do" } }, {}, {}, {}] },
					},
					{
						id: "calendar:Tasks",
						state: {
							month: "2026-12",
							dateField: "Due",
							shown: [
								{ id: "r1", date: "2026-12-03" },
								{ id: "r2", date: "2026-12-03" },
							],
							undated: 1,
						},
					},
				])
				const opened = yield* page.act({ id: "gallery:Projects", action: "ActivatedRecord", input: { item: "r2" } })
				expect(opened.results[0].error).toBeUndefined()
				const missing = yield* page.act({ id: "calendar:Tasks", action: "ActivatedRecord", input: { item: "zz" } })
				expect(missing.results[0].error).toContain("no record zz")
				const moved = yield* page.act({ id: "calendar:Tasks", action: "ChoseMonth", input: { month: "2027-01" } })
				expect(moved.results[0].after).toMatchObject({ month: "2027-01", shown: [{ id: "r3" }] })
				yield* TestHost.settle
				expect(page.root.text()).toContain("opened=r2")
				expect(page.root.text()).toContain("January 2027")
			}),
		))
})
