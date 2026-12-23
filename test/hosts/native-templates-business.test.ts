import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { SchedulingNative } from "../../src/templates/scheduling/native/App.ts"
import { pageOf, slotsOf } from "../../src/templates/scheduling/native/screens/Book.ts"
import { freeSlots } from "../../src/templates/scheduling/native/screens/FindTime.ts"
import { timeZone as teamZone } from "../../src/templates/scheduling/domain/Scheduling.ts"
import { wallTime } from "../../src/dates/DateMath.ts"
import { SchedulingRoute } from "../../src/templates/scheduling/routes.ts"
import { Scheduling } from "../../src/templates/scheduling/services/Scheduling.ts"
import { sampleClock, sampleNow } from "../../src/templates/shared/clock.ts"
import { SampleLatency, SampleOutage } from "../../src/templates/shared/sample.ts"
import { TablesNative } from "../../src/templates/tables/native/App.ts"
import { TablesRoute } from "../../src/templates/tables/routes.ts"
import { Base } from "../../src/templates/tables/services/Base.ts"
import { role } from "./native.ts"

// The business templates on a phone, driven as a person would: the screens over the browser's
// routes, queries and sample services, on a native stack.

const fast = Layer.succeed(SampleLatency, 0)

const layers = (routes: Parameters<typeof RouterStack.layer>[0]) => Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer(routes), fast)

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<ReturnType<typeof layers>>>, routes: Parameters<typeof RouterStack.layer>[0]) =>
	effect.pipe(Effect.scoped, Effect.provide(layers(routes)), Effect.runPromise)

const press = { x: 0, y: 0 }

/** The first company and contact, and an owner the company doesn't have, as the sample base starts. */
const base = await Effect.gen(function* () {
	const base = yield* Base
	const company = (yield* base.records("Companies"))[0]!
	const contact = (yield* base.records("Contacts"))[0]!
	const owner = (yield* base.fields("Companies")).find((f) => f.key === "owner")!.options!.find((o) => o.value !== company.values["owner"])!
	const companies = yield* base.records("Companies")
	// one with no contract on file, which can't be Won
	const bare = companies.find((c) => c.values["stage"] !== "won" && c.values["stage"] !== "proposal" && ((c.values["contracts"] as ReadonlyArray<string> | undefined) ?? []).length === 0)!
	const other = companies.find((c) => c.id !== company.id && c.id !== bare.id)!
	return { company, contact, owner, bare, other }
}).pipe(Effect.provide(Base.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("tables on native", () => {
	it("renames, duplicates and deletes a view from a long press in the drawer", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				const drawer = () => play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* drawer()
				yield* play.fire(role("link", { name: "Pipeline" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Rename…" }), "press", press)
				yield* play.fire(Locator.testId("view-name"), "input", { value: "Deals" })
				yield* play.fire(Locator.testId("view-name-save"), "press", press)
				yield* play.expect(Locator.testId("view-name")).toBeAbsent()
				yield* play.expect(Locator.text("Deals")).toExist()
				yield* drawer()
				yield* play.expect(role("link", { name: "Deals" })).toExist()
				yield* play.fire(role("link", { name: "Deals" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Duplicate" }), "press", press)
				yield* play.expect(role("link", { name: "Deals copy" })).toExist()
				yield* play.fire(role("link", { name: "Deals copy" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Delete view…" }), "press", press)
				yield* play.fire(role("button", { name: "Delete view" }), "press", press)
				yield* drawer()
				yield* play.expect(role("link", { name: "Deals copy" })).toBeAbsent()
				yield* play.expect(role("link", { name: "Deals" })).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("says when a table can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				for (const path of ["/tables/Projects"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: TablesRoute },
		))

	it("opens a table and a record, changes its owner, and adds a record", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* play.expect(Locator.testId(`record-${base.company.id}`)).toExist()
				yield* play.fire(role("button", { name: /^Contacts/u }), "press", press)
				yield* play.expect(Locator.testId(`record-${base.contact.id}`)).toExist()
				yield* play.fire(role("button", { name: /^Companies/u }), "press", press)
				yield* play.fire(Locator.testId(`record-${base.company.id}`), "press", press)
				yield* play.expect(role("button", { name: `Title: ${base.company.title}. Edit` })).toExist()
				yield* play.fire(Locator.testId("detail-owner"), "press", press)
				yield* play.fire(role("radio", { name: base.owner.label }), "press", press)
				yield* play.expect(role("button", { name: `Owner: ${base.owner.label}` })).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(Locator.testId("new-record"), "press", press)
				yield* play.expect(role("button", { name: "Title: New company. Edit" })).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("shows a board view as columns and a calendar view as a month, and opens a card", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* (yield* Router.Router).navigate("/tables/companies/views/pipeline")
				yield* play.expect(Locator.testId(`card-${base.company.id}`)).toExist()
				yield* play.fire(Locator.testId(`card-${base.company.id}`), "press", press)
				yield* play.expect(role("button", { name: `Title: ${base.company.title}. Edit` })).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* (yield* Router.Router).navigate("/tables/companies/views/renewals")
				yield* play.expect(role("button", { name: "Next month" })).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("fills the intake form: says what's missing, then takes the response and offers another", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* (yield* Router.Router).navigate("/tables/companies/views/intake")
				yield* play.expect(role("heading", { name: "Tell us about your company" })).toExist()
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("Fix 3 fields to submit")).toExist()
				yield* play.fire(Locator.testId("field-title"), "input", { value: "Kestrel Labs" })
				yield* play.fire(Locator.testId("field-website"), "input", { value: "kestrel" })
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("Fix 2 fields to submit")).toExist()
				yield* play.fire(Locator.testId("field-website"), "input", { value: "kestrel.example" })
				yield* play.fire(role("button", { name: /^Industry: /u }).pipe(Locator.inside(Locator.testId("question-industry"))), "press", press)
				yield* play.fire(role("radio", { name: "Software" }), "press", press)
				yield* play.fire(Locator.testId("field-headcount"), "input", { value: "40" })
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("Thanks! Someone from our team will be in touch tomorrow.")).toExist()
				yield* play.fire(role("button", { name: "Submit another response" }), "press", press)
				yield* play.expect(Locator.testId("field-title")).toExist()

				// the response is a new company in the table's list
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(Locator.testId("table-search"), "input", { value: "Kestrel" })
				yield* play.expect(Locator.text("Kestrel Labs")).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("searches a table, deletes a record from its screen, and deletes two from the list", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* play.expect(Locator.testId(`record-${base.company.id}`)).toExist()
				yield* play.fire(Locator.testId("table-search"), "input", { value: base.company.title.slice(0, 5) })
				yield* play.expect(Locator.testId(`record-${base.company.id}`)).toExist()
				yield* play.fire(Locator.testId("table-search"), "input", { value: "zzzz" })
				yield* play.expect(Locator.text("No companies match “zzzz”")).toExist()
				yield* play.fire(Locator.testId("table-search"), "input", { value: "" })

				yield* play.fire(Locator.testId(`record-${base.company.id}`), "press", press)
				yield* play.fire(role("button", { name: "Delete" }), "press", press)
				yield* play.expect(role("heading", { name: `Delete ${base.company.title}?` })).toExist()
				yield* play.fire(Locator.make("the dialog's Delete", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && n.props?.["accessibilityLabel"] === "Delete").slice(-1)), "press", press)
				yield* play.expect(Locator.text(`Deleted ${base.company.title}`)).toExist()
				yield* play.expect(Locator.testId(`record-${base.company.id}`)).toBeAbsent()

				yield* play.fire(Locator.testId(`record-${base.bare.id}`), "longPress", press)
				yield* play.fire(Locator.testId(`record-${base.other.id}`), "press", press)
				yield* play.fire(role("button", { name: "Delete" }), "press", press)
				yield* play.expect(role("heading", { name: "Delete 2 companies?" })).toExist()
				// the dialog's Delete, drawn after the selection bar's
				yield* play.fire(Locator.make("the dialog's Delete", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && n.props?.["accessibilityLabel"] === "Delete").slice(-1)), "press", press)
				yield* play.expect(Locator.text("Deleted 2 companies")).toExist()
				yield* play.expect(Locator.testId(`record-${base.bare.id}`)).toBeAbsent()
			}),
			{ routes: TablesRoute },
		))

	it("asks the assistant, accepts one of its edits and undoes it, and opens what another changes", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* play.fire(Locator.testId("open-assistant"), "press", press)
				yield* play.expect(Locator.testId("assistant-panel")).toExist()
				yield* play.fire(Locator.testId("assistant-accept-northline-arr"), "press", press)
				yield* play.expect(Locator.testId("assistant-undo-northline-arr")).toExist()
				yield* play.fire(Locator.testId("assistant-undo-northline-arr"), "press", press)
				yield* play.expect(Locator.testId("assistant-undo-northline-arr")).toBeAbsent()
				yield* play.fire(Locator.testId("assistant-target-grace-role"), "press", press)
				yield* play.expect(Locator.testId("assistant-panel")).toBeAbsent()
				yield* play.expect(Locator.text("Grace Liu")).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("changes a stage from the list's chip, and puts it back when the stage is refused", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				const chip = Locator.testId(`chip-${base.bare.id}-stage`)
				yield* play.fire(chip, "press", press)
				yield* play.fire(role("radio", { name: "Proposal" }), "press", press)
				yield* play.expect(role("button", { name: "Stage: Proposal" }).pipe(Locator.inside(Locator.testId(`record-${base.bare.id}`)))).toExist()
				yield* play.fire(chip, "press", press)
				yield* play.fire(role("radio", { name: "Won" }), "press", press)
				yield* play.expect(Locator.text(`Attach a signed contract to ${base.bare.title} before moving it to Won.`)).toExist()
				yield* play.expect(role("button", { name: "Stage: Proposal" }).pipe(Locator.inside(Locator.testId(`record-${base.bare.id}`)))).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("adds a select field from Display, renames it, deletes it, and saves a sorted view as new", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* play.expect(Locator.testId(`record-${base.company.id}`)).toExist()
				// with saved views, Display waits behind a button
				yield* play.fire(role("button", { name: "Filter and display" }), "press", press)
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("button", { name: "+ New field" }), "press", press)
				yield* play.expect(Locator.text("New field")).toExist()
				yield* play.fire(Locator.testId("field-save"), "press", press)
				yield* play.expect(Locator.text("Give the field a name.")).toExist()
				yield* play.fire(Locator.testId("field-name"), "input", { value: "Tier" })
				yield* play.fire(role("button", { name: /Select$/u }), "press", press)
				yield* play.fire(Locator.testId("field-choice-0"), "input", { value: "Gold" })
				yield* play.fire(role("button", { name: "Color of Gold: Gray" }), "press", press)
				yield* play.fire(role("radio", { name: "Blue" }), "press", press)
				yield* play.expect(role("button", { name: "Color of Gold: Blue" })).toExist()
				yield* play.fire(role("button", { name: "+ Add choice" }), "press", press)
				yield* play.fire(Locator.testId("field-choice-1"), "input", { value: "Silver" })
				yield* play.fire(Locator.testId("field-save"), "press", press)
				yield* play.expect(Locator.text("New field")).toBeAbsent()

				// the new field is in Display, with its own Edit
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("button", { name: "Edit field: Tier" }), "press", press)
				yield* play.expect(Locator.text("Edit Tier")).toExist()
				yield* play.fire(Locator.testId("field-name"), "input", { value: "Plan tier" })
				yield* play.fire(Locator.testId("field-save"), "press", press)
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("button", { name: "Edit field: Plan tier" }), "press", press)
				yield* play.fire(role("button", { name: "Delete field" }), "press", press)
				yield* play.fire(Locator.testId("field-confirm-delete"), "press", press)
				yield* play.expect(Locator.text("Edit Plan tier", { exact: false })).toBeAbsent()
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.expect(role("button", { name: "Edit field: Plan tier" })).toBeAbsent()

				yield* play.fire(role("radio", { name: "Title" }), "press", press)
				yield* play.fire(role("button", { name: "Close" }), "press", press)
				yield* play.fire(role("button", { name: "Save as new" }), "press", press)
				yield* play.fire(Locator.testId("view-name"), "input", { value: "By name" })
				yield* play.fire(role("button", { name: "Save view" }), "press", press)
				yield* play.expect(role("button", { name: "By name" })).toExist()
			}),
			{ routes: TablesRoute },
		))
})

/** The first open time on the sample's Intro call page. */
const firstSlot = await Effect.gen(function* () {
	const s = yield* Scheduling
	const now = new Date(yield* sampleClock).toISOString()
	const page = pageOf({ _tag: "Page", host: "esther", type: "intro" }, { types: yield* s.types, people: yield* s.people, availability: yield* s.availability, bookings: yield* s.bookings })!
	return [...slotsOf(page, yield* s.events, now).values()][0]![0]!
}).pipe(Effect.provide(Scheduling.sample.pipe(Layer.provide(fast))), Effect.runPromise)

/** The first time you and Priya are both free for half an hour, and its day in the team's zone. */
const sharedSlot = await Effect.gen(function* () {
	const s = yield* Scheduling
	const now = new Date(yield* sampleClock).toISOString()
	const month = wallTime(Date.parse(now), teamZone).date.slice(0, 7)
	const slot = freeSlots(yield* s.people, ["esther", "priya"], yield* s.events, yield* s.availability, { month, duration: 30, now }).slots[0]!
	return { ...slot, day: wallTime(Date.parse(slot.start), teamZone).date }
}).pipe(Effect.provide(Scheduling.sample.pipe(Layer.provide(fast))), Effect.runPromise)

/** One of your own single events this month, and an empty weekday to move it to. */
const movable = await Effect.gen(function* () {
	const s = yield* Scheduling
	const now = new Date(yield* sampleClock).toISOString()
	const today = wallTime(Date.parse(now), teamZone).date
	const mine = (yield* s.events).filter((e) => e.calendar === "esther" && e.repeat === undefined && e.allDay !== true && e.locked === undefined)
	const event = mine.find((e) => e.start.slice(0, 7) === today.slice(0, 7) || e.start.slice(0, 10) >= today)!
	const day = wallTime(Date.parse(event.start), teamZone).date
	const to = `${day.slice(0, 8)}${day.slice(8) === "15" ? "16" : "15"}`
	return { event, day, to }
}).pipe(Effect.provide(Scheduling.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("scheduling on native", () => {
	it("says when the calendar, find a time and booking can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				for (const path of ["/", "/find-a-time", "/book/ada/intro"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: SchedulingRoute },
		))

	it("makes a booking page, says what it's missing first, edits one, and pauses one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.fire(role("button", { name: "Booking pages" }), "press", press)
				yield* play.fire(Locator.testId("type-new"), "press", press)
				yield* play.fire(Locator.testId("type-length-30"), "press", press)
				yield* play.fire(Locator.testId("type-save"), "press", press)
				yield* play.expect(Locator.text("Give the page a title.")).toExist()
				yield* play.expect(Locator.text("Offer at least one length.")).toExist()
				yield* play.fire(Locator.testId("type-title"), "input", { value: "Pairing session" })
				yield* play.fire(Locator.testId("type-slug"), "input", { value: "Pairing Session" })
				yield* play.fire(Locator.testId("type-length-60"), "press", press)
				yield* play.fire(Locator.testId("type-color-green"), "press", press)
				yield* play.fire(Locator.testId("type-save"), "press", press)
				yield* TestHost.settle
				yield* play.expect(Locator.testId("type-pairing-session")).toExist()
				yield* play.expect(Locator.testId("type-save")).toBeAbsent()
				yield* play.expect(Locator.text("Saved “Pairing session”")).toExist()

				yield* play.fire(Locator.testId("type-intro-edit"), "press", press)
				yield* play.fire(Locator.testId("type-title"), "input", { value: "First call" })
				yield* play.fire(Locator.testId("type-save"), "press", press)
				yield* TestHost.settle
				yield* play.expect(Locator.text("First call", { exact: false })).toExist()

				yield* play.fire(role("switch", { name: "Taking bookings: First call" }), "change", { checked: false })
				yield* TestHost.settle
				yield* play.expect(Locator.text("Paused · 30 min or 15 min")).toExist()
			}),
			{ routes: SchedulingRoute },
		))

	it("picks a time on a booking page, books it, and sees it in bookings", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.fire(role("button", { name: "Booking pages" }), "press", press)
				yield* play.fire(Locator.testId("type-intro"), "press", press)
				yield* play.expect(role("heading", { name: "Intro call" })).toExist()
				yield* play.fire(Locator.testId("book-submit"), "press", press)
				yield* play.expect(Locator.text("Pick a time.")).toExist()
				yield* play.fire(Locator.testId(`slot-${firstSlot.start}`), "press", press)
				yield* play.fire(Locator.testId("book-submit"), "press", press)
				yield* play.expect(Locator.text("Add your name.")).toExist()
				yield* play.fire(Locator.testId("book-name"), "input", { value: "Ada Lovelace" })
				yield* play.fire(Locator.testId("book-email"), "input", { value: "ada@example.com" })
				yield* play.fire(Locator.testId("book-submit"), "press", press)
				yield* play.expect(Locator.text("Booked")).toExist()
				yield* play.expect(role("heading", { name: /^Upcoming/u })).toExist()
				yield* play.expect(Locator.text("Ada Lovelace", { exact: false })).toExist()
			}),
			{ routes: SchedulingRoute },
		))
	it("opens an event, moves it to another day, and puts it back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				const calendar = Locator.testId("calendar-screen")
				for (let i = 0; i < 3 && movable.day.slice(0, 7) !== wallTime(Date.parse(sampleNow), teamZone).date.slice(0, 7); i++) yield* play.fire(Locator.testId("next-month"), "press", press)
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${movable.day}`)), "press", press)
				const row = Locator.inside(calendar, Locator.testId(`record-${movable.event.id}`))
				yield* play.fire(row, "press", press)
				yield* play.expect(Locator.testId("event-details")).toExist()
				yield* play.fire(role("button", { name: "Close" }), "press", press)
				yield* play.fire(row, "accessibilityAction", { actionName: "move" })
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${movable.to}`)), "press", press)
				yield* play.expect(Locator.text(`Moved ${movable.event.title}`, { exact: false })).toExist()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${movable.day}`)), "press", press)
				yield* play.expect(row).toExist()
			}),
			{ routes: SchedulingRoute },
		))

	it("adds an event, asking for a title first, and sees it on today", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.fire(Locator.testId("new-event"), "press", press)
				yield* play.expect(role("heading", { name: "New event" })).toExist()
				yield* play.fire(Locator.testId("save-event"), "press", press)
				yield* play.expect(Locator.text("Add a title.")).toExist()
				yield* play.fire(Locator.testId("event-title"), "input", { value: "Desk move" })
				yield* play.fire(Locator.testId("save-event"), "press", press)
				yield* play.expect(Locator.text("Added Desk move")).toExist()
				const calendar = Locator.testId("calendar-screen")
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${wallTime(Date.parse(sampleNow) + 30 * 60_000, teamZone).date}`)), "press", press)
				yield* play.expect(Locator.inside(calendar, Locator.text("Desk move"))).toExist()
			}),
			{ routes: SchedulingRoute },
		))

	it("renames an event, deletes it, and puts it back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				const calendar = Locator.testId("calendar-screen")
				for (let i = 0; i < 3 && movable.day.slice(0, 7) !== wallTime(Date.parse(sampleNow), teamZone).date.slice(0, 7); i++) yield* play.fire(Locator.testId("next-month"), "press", press)
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${movable.day}`)), "press", press)
				const row = Locator.inside(calendar, Locator.testId(`record-${movable.event.id}`))
				yield* play.fire(row, "press", press)
				yield* play.fire(Locator.testId("edit-event"), "press", press)
				yield* play.fire(Locator.testId("event-title"), "input", { value: "Renamed sync" })
				yield* play.fire(Locator.testId("save-event"), "press", press)
				yield* play.expect(Locator.text("Saved Renamed sync")).toExist()
				yield* play.expect(Locator.inside(calendar, Locator.text("Renamed sync"))).toExist()

				yield* play.fire(row, "press", press)
				yield* play.fire(Locator.testId("delete-event"), "press", press)
				yield* play.expect(Locator.text("Deleted Renamed sync")).toExist()
				yield* play.expect(row).toBeAbsent()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.expect(row).toExist()
			}),
			{ routes: SchedulingRoute },
		))

	it("shows the day's hours, adds an event on an empty one, and puts London beside them", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.fire(role("radio", { name: "Day" }), "press", press)
				const grid = Locator.testId("time-grid")
				yield* play.fire(Locator.inside(grid, role("button", { name: /^New event, .+, 11:00 PM$/u })), "press", press)
				yield* play.expect(role("heading", { name: "New event" })).toExist()
				yield* play.fire(Locator.testId("event-title"), "input", { value: "Late call" })
				yield* play.fire(Locator.testId("save-event"), "press", press)
				yield* play.expect(Locator.text("Added Late call")).toExist()
				yield* play.expect(Locator.inside(grid, Locator.text("Late call"))).toExist()

				yield* play.fire(role("button", { name: "Second time zone" }), "press", press)
				yield* play.fire(role("radio", { name: "London" }), "press", press)
				yield* play.expect(role("button", { name: "Second time zone: London" })).toExist()
				yield* play.fire(role("radio", { name: "Month" }), "press", press)
				yield* play.expect(grid).toBeAbsent()
			}),
			{ routes: SchedulingRoute },
		))

	it("turns Saturday on with working hours, and off again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* (yield* Router.Router).navigate("/availability")
				yield* play.fire(role("switch", { name: "Saturday" }), "change", { checked: true })
				yield* play.expect(Locator.testId("add-hours-6")).toExist()
				yield* play.fire(Locator.testId("day-6"), "change", { checked: false })
				yield* play.expect(Locator.testId("add-hours-6")).toBeAbsent()
			}),
			{ routes: SchedulingRoute },
		))

	it("works a day off after all, and takes a date's other hours away", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* (yield* Router.Router).navigate("/availability")
				yield* play.expect(role("heading", { name: "Date overrides" })).toExist()
				const dates = Locator.make("the date overrides", (root) => Locator.elements(root).filter((n) => /^override-\d{4}-\d{2}-\d{2}$/u.test(String(n.props?.["testID"] ?? ""))))
				const found = Locator.all(play.root.container, dates).map((n) => String(n.props?.["testID"]))
				expect(found.length).toBe(2)
				const [off, other] = found as [string, string]
				yield* play.fire(Locator.testId(off), "change", { checked: true })
				yield* TestHost.settle
				yield* play.expect(Locator.text("Day off", { exact: false })).toBeAbsent()
				yield* play.fire(Locator.testId(`${other}-remove`), "press", press)
				yield* TestHost.settle
				yield* play.expect(Locator.testId(other)).toBeAbsent()
			}),
			{ routes: SchedulingRoute },
		))

	it("shows a teammate's calendar beside yours, and hides it again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.expect(Locator.testId("calendar-sofia")).toExist()
				// the events the month's days count
				const days = Locator.make("the month's days", (root) => Locator.elements(root).filter((n) => /^day-\d{4}-/u.test(String(n.props?.["testID"] ?? ""))))
				const counted = () => Locator.all(play.root.container, days).reduce((sum, n) => sum + Number(/, (\d+)$/u.exec(String(n.props?.["accessibilityLabel"] ?? ""))?.[1] ?? 0), 0)
				const mine = counted()
				yield* play.fire(Locator.testId("calendar-sofia"), "press", press)
				expect(counted()).toBeGreaterThan(mine)
				yield* play.fire(Locator.testId("calendar-sofia"), "press", press)
				expect(counted()).toBe(mine)
			}),
			{ routes: SchedulingRoute },
		))

	it("finds a time with Priya, schedules it, and sees it on the calendar", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.fire(Locator.testId("find-time"), "press", press)
				const find = Locator.testId("find-screen")
				yield* play.fire(Locator.testId("person-priya"), "press", press)
				yield* play.fire(Locator.inside(find, Locator.testId(`day-${sharedSlot.day}`)), "press", press)
				yield* play.fire(Locator.testId(`record-${sharedSlot.start}`), "press", press)
				yield* play.expect(role("heading", { name: "New meeting" })).toExist()
				yield* play.fire(Locator.testId("find-schedule"), "press", press)
				yield* play.expect(Locator.text("Give the meeting a title.")).toExist()
				yield* play.fire(Locator.testId("find-title"), "input", { value: "Roadmap review" })
				yield* play.fire(Locator.testId("find-schedule"), "press", press)
				yield* play.expect(Locator.text("Scheduled Roadmap review")).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				const calendar = Locator.testId("calendar-screen")
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${sharedSlot.day}`)), "press", press)
				yield* play.expect(Locator.inside(calendar, Locator.text("Roadmap review"))).toExist()
			}),
			{ routes: SchedulingRoute },
		))
})
