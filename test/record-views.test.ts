import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Calendar, CalendarEvents, CalendarMessage, type CalendarProps, monthOf, shiftMonth, weeksOf } from "../src/Calendar.ts"
import { Gallery, GalleryEvents, GalleryMessage, type GalleryProps } from "../src/Gallery.ts"
import type { Item, Property } from "../src/Property.ts"
import { run, serverHtml, ssr } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"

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

const gallery: GalleryProps = { label: "Projects", records: items, fields: properties, view: { cover: "cover" } }
const calendar: CalendarProps = {
	label: "Tasks",
	records: items,
	fields: properties,
	month: "2026-12",
	today: "2026-12-03",
	locale: "en-US",
	links: { previous: "?month=2026-11", next: "?month=2027-01", today: "?month=2026-12" },
}

describe("K-GALLERY", () => {
	it("renders independently focusable record actions and URL fields", async () => {
		const html = await ssr(Gallery, {
			...gallery,
			records: items.map((item) => ({ ...item, values: { ...item.values, web: "https://example.test" } })),
			fields: [{ key: "web", label: "Website", kind: "url" }],
		})
		expect(html).toMatch(/<a href="\/r\/r1"[^>]*>[^<]*<\/a>.*<a href="https:\/\/example.test"/u)
		expect(html).toMatch(/<button type="button"[^>]*>[^<]*<\/button>.*<a href="https:\/\/example.test"/u)
		expect(html).not.toContain('tabindex="-1"')
	})

	it("renders a list of cards: links where records have one, a cover, and the first fields", async () => {
		const html = await ssr(Gallery, gallery)
		expect(html).toMatch(/<ul [^>]*aria-label="Projects"/u)
		expect(html).toMatch(/<a href="\/r\/r1"/u)
		expect(html).toMatch(/<img [^>]*src="\/a.png"/u)
		expect(html).toContain("Unnamed record")
		expect(html).toContain("To do")
		// a record without a link is a button that asks to open it
		expect(html).toMatch(/<button type="button"[^>]*>.*Unnamed record/u)
		// the cover field isn't shown as a field too
		expect(html).not.toContain(">Cover<")
		// every card shows the same fields, an empty one as a dash, so a row's fields line up
		expect(html.match(/>Status</gu)).toHaveLength(items.length)
		expect(html).toContain('title="No status"')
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
		// a piece with no record places its empty slot, so it renders under a page, as in an app
		const html = await serverHtml((h) => Gallery(h, { props: { ...gallery, records: [], empty: { title: "No projects", hint: "Add one." } } }))
		expect(html).toContain("No projects")
		expect(html).toContain("Add one.")
	})
})

describe("K-CALENDAR reads its date field from the view", () => {
	const two: ReadonlyArray<Property> = [...properties, { key: "start", label: "Start", kind: "date" }]
	const both: ReadonlyArray<Item> = [
		{ id: "a", title: "Kickoff", href: "/r/a", values: { due: "2026-12-20", start: "2026-12-02" } },
		{ id: "b", title: "Review", href: "/r/b", values: { due: "2026-12-21", start: "2026-12-09" } },
	]

	it("places records on view.start, and on the first date field without one", async () => {
		const byStart = await ssr(Calendar, { ...calendar, records: both, fields: two, view: { start: "start" } })
		expect(byStart).toMatch(/datetime="2026-12-02".*Kickoff/su)
		expect(byStart).toContain('aria-label="Tasks by Start"')
		const byDue = await ssr(Calendar, { ...calendar, records: both, fields: two })
		expect(byDue).toContain('aria-label="Tasks by Due"')
		expect(byDue).toMatch(/datetime="2026-12-20".*Kickoff/su)
	})

	it("leaves out what the view's filter does", async () => {
		const html = await ssr(Calendar, {
			...calendar,
			records: both,
			fields: two,
			view: { start: "start", filter: { conditions: [{ key: "title", op: "contains", value: "Rev" }], match: "all" } },
		})
		expect(html).toContain("Review")
		expect(html).not.toContain("Kickoff")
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
		const html = await ssr(Calendar, calendar)
		expect(html).toContain("December 2026")
		expect(html).toMatch(/<table [^>]*aria-labelledby=/u)
		expect(html).toMatch(/<th scope="col" abbr="Sunday"[^>]*>Sun<\/th>/u)
		expect(html).toMatch(/<time datetime="2026-12-03" aria-label="Thursday, December 3, 2026" aria-current="date"/u)
		expect(html).toMatch(/<a href="\/r\/r1"[^>]*aria-label="Launch plan"[^>]*>.*?Launch plan.*?<\/a>/u)
		// a chip shows the view's first select field as its glyph, and every visible field in its title
		expect(html).toMatch(/title="Launch plan\nStatus: To do\nCover: \/a.png"/u)
		// a date with a time sits on its day; a record from the trailing week shows there
		expect(html).toContain("Unnamed record")
		expect(html).toContain("Retro")
		expect(html).toMatch(/<a href="\?month=2026-11" aria-label="Previous month"/u)
	})

	it("leads a timed record's chip with its time, and shows a toned choice as its dot", async () => {
		const html = await ssr(Calendar, {
			...calendar,
			records: [{ id: "a1", title: "Lena Hoffmann", values: { due: "2026-12-08T09:30", who: "anna" } }],
			fields: [
				{ key: "due", label: "Due", kind: "date" },
				{ key: "who", label: "Therapist", kind: "select", options: [{ value: "anna", label: "Anna Weber", tone: "blue" }] },
			],
		})
		expect(html).toMatch(/aria-label="9:30\sAM Lena Hoffmann"/u)
		expect(html).toMatch(/>9:30\sAM<\/span>/u)
		expect(html).toMatch(/role="img" aria-label="Anna Weber"/u)
	})

	it("never reads the clock while rendering: today comes from props, or after hydration", async () => {
		const { today: _today, ...withoutToday } = calendar
		const html = await ssr(Calendar, withoutToday)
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
		const html = await ssr(Calendar, { ...calendar, fields: properties.filter((p) => p.kind !== "date") })
		expect(html).toContain("No date field")
	})

	it("opens records and asks for well-formed months only", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(Calendar, calendar), (s) => {
					s.send(CalendarMessage.ActivatedRecord({ item: "r1" })).emitted(CalendarEvents.RequestedOpen({ item: "r1" }))
					s.send(CalendarMessage.PickedMonth({ month: "2027-01" })).emitted(
						CalendarEvents.RequestedMonth({ month: "2027-01" }),
					)
					s.send(CalendarMessage.PickedMonth({ month: "January" })).check((c) => expect(c.emitted).toHaveLength(0))
					s.send(CalendarMessage.PickedMonth({ month: "2026-12" })).check((c) => expect(c.emitted).toHaveLength(0))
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
				onEmit: {
					RequestedOpen: ({ item }) => PageMessage.Opened({ item }),
					RequestedCreate: () => undefined,
				},
			}),
			Calendar(h, {
				props: { ...calendar, month: model.month },
				onEmit: {
					RequestedOpen: ({ item }) => PageMessage.Opened({ item }),
					RequestedMonth: ({ month }) => PageMessage.Moved({ month }),
					RequestedEdit: () => undefined,
					RequestedCreate: () => undefined,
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
							records: 4,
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
				const moved = yield* page.act({ id: "calendar:Tasks", action: "PickedMonth", input: { month: "2027-01" } })
				expect(moved.results[0].after).toMatchObject({ month: "2027-01", shown: [{ id: "r3" }] })
				yield* TestHost.settle
				expect(page.root.text()).toContain("opened=r2")
				expect(page.root.text()).toContain("January 2027")
			}),
		))
})
