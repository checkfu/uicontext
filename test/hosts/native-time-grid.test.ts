import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, it } from "vitest"
import type { TimeGridProps } from "../../src/schedule/TimeGrid.ts"
import { TimeGrid, type TimeGridOptions } from "../../src/native/TimeGrid.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { localeSource } from "../../src/locale/key.ts"
import { role, type Accepts, parity } from "./native.ts"

// The hours on a phone: a tap opens an event or asks for one on an empty hour, Previous and Next
// move by the view's span, and a second zone labels its own hours.

// a phone opens an event to change it, so there are no drags to snap, settle or shade working hours for
parity<Accepts<TimeGridOptions<never>, Omit<TimeGridProps, "step" | "outcomes" | "workingHours" | "agentId">>>(true)

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Created: { start: Schema.String }, Dated: { date: Schema.String }, Viewed: { view: Schema.String } })
type Message = typeof Message.Type

const Harness = Native.component({
	name: "Harness",
	props: Schema.Struct({ view: Schema.Literals(["day", "week"]) }),
	model: Schema.Struct({ date: Schema.String, view: Schema.Literals(["day", "week"]), last: Schema.String }),
	message: Message,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: ($) => ({ date: "2026-12-09", view: $.props.view, last: "" }),
	update: {
		Opened: ($, { id }) => $.evolve({ last: `opened ${id}` }),
		Created: ($, { start }) => $.evolve({ last: `new ${start}` }),
		Dated: ($, { date }) => $.evolve({ date }),
		Viewed: ($, { view }) => (view === "day" || view === "week" ? $.evolve({ view }) : $.model),
	},
	view: (h, model) => h.view.children(
		h.text.children(model.last),
		TimeGrid(h, {
			label: "Calendar",
			date: model.date,
			view: model.view,
			views: ["day", "week"],
			timeZone: "America/New_York",
			secondZone: "Europe/London",
			now: "2026-12-09T15:20:00Z",
			locale: "en-US",
			occurrences: [
				{ id: "a", event: "a", title: "Design review", start: "2026-12-09T14:00:00Z", end: "2026-12-09T15:00:00Z" },
				{ id: "d", event: "d", title: "Offsite", start: "2026-12-10", end: "2026-12-10", allDay: true },
			],
			onOpen: (id) => Message.Opened({ id }),
			onCreate: (start) => Message.Created({ start }),
			onDate: (date) => Message.Dated({ date }),
			onView: (view) => Message.Viewed({ view }),
		}),
	),
})

describe("native time grid", () => {
	it("opens an event, adds one on an empty hour, and pages by the view's span", () => {
		const s = Scene.start(Harness, { view: "day" })
		s.expect(role("heading", { name: "Wednesday, December 9, today" })).toExist()
		s.expect(Locator.text("GMT", { exact: false })).toExist()
		s.fire(role("button", { name: "Design review, 9:00 AM – 10:00 AM, Wednesday, December 9" }), "press", { x: 0, y: 0 })
		s.expect(Locator.text("opened a")).toExist()
		s.fire(role("button", { name: "New event, Wednesday, December 9, 2:00 PM" }), "press", { x: 0, y: 0 })
		s.expect(Locator.text("new 2026-12-09T19:00:00.000Z")).toExist()
		// the all-day event is tomorrow: not on this day
		s.expect(Locator.text("Offsite")).toBeAbsent()
		s.fire(role("button", { name: "Next" }), "press", { x: 0, y: 0 })
		s.expect(role("heading", { name: "Thursday, December 10" })).toExist()
		s.expect(Locator.text("Offsite")).toExist()
	})

	it("a week starts on the locale's first day and pages by seven", () => {
		const s = Scene.start(Harness, { view: "week" })
		s.expect(Locator.text("December 2026")).toExist()
		s.expect(role("heading", { name: "Wednesday, December 9, today" })).toExist()
		s.fire(role("button", { name: "Previous" }), "press", { x: 0, y: 0 })
		// Intl puts thin spaces around the dash
		s.expect(role("heading", { name: /^Nov 29\s–\sDec 5, 2026$/ })).toExist()
	})
})
