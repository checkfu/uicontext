import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { run, ssr, textOf } from "./kit-harness.ts"
import { daysSummary, hoursSummary, overnight, weekOrder, WeeklyHours, WeeklyHoursValue, withDay, withinHours } from "../src/WeeklyHours.ts"

// Weekly hours: days on and off, the hours between, overnight windows, and the summary a row shows.

const plain = {}
const weekdays: WeeklyHoursValue = { days: [1, 2, 3, 4, 5], from: "09:00", to: "17:00" }
const nights: WeeklyHoursValue = { days: [1, 2], from: "22:00", to: "07:00" }

describe("weekly hours", () => {
	it("turns a day on or off and keeps the days in order", () => {
		expect(withDay(weekdays, 6).days).toEqual([1, 2, 3, 4, 5, 6])
		expect(withDay(weekdays, 3).days).toEqual([1, 2, 4, 5])
		expect(weekOrder(1)).toEqual([1, 2, 3, 4, 5, 6, 0])
		expect(weekOrder(6)).toEqual([6, 0, 1, 2, 3, 4, 5])
	})

	it("knows when the hours are running, overnight ones into the next morning", () => {
		expect(withinHours(weekdays, 2, "09:00")).toBe(true)
		expect(withinHours(weekdays, 2, "17:00")).toBe(false)
		expect(withinHours(weekdays, 6, "12:00")).toBe(false)
		expect(overnight(nights)).toBe(true)
		// Tuesday night runs into Wednesday morning, but Wednesday night isn't on
		expect(withinHours(nights, 3, "06:30")).toBe(true)
		expect(withinHours(nights, 3, "23:00")).toBe(false)
		expect(withinHours(nights, 1, "06:30")).toBe(false)
		expect(withinHours({ days: [0], from: "00:00", to: "00:00" }, 0, "13:00")).toBe(true)
	})

	it("says the hours in a few words", () => {
		expect(daysSummary(plain, [1, 2, 3, 4, 5])).toBe("Weekdays")
		expect(daysSummary(plain, [0, 1, 2, 3, 4, 5, 6])).toBe("Every day")
		expect(daysSummary(plain, [6, 0])).toBe("Weekends")
		expect(daysSummary(plain, [])).toBe("No days")
		expect(daysSummary(plain, [5, 1, 3], 1)).toBe("Mon, Wed, and Fri")
		expect(hoursSummary(plain, weekdays, { hour12: true })).toBe("Weekdays, 9:00 AM – 5:00 PM")
		expect(hoursSummary(plain, { days: [0, 6], from: "08:00", to: "08:00" })).toBe("Weekends, all day")
		expect(hoursSummary(plain, { ...weekdays, days: [] })).toBe("No days")
	})
})

const Message = UiSchema.TaggedEnum({ Changed: { hours: WeeklyHoursValue } })
const Harness = Html.component({ name: "WeeklyHoursHarness", model: Schema.Struct({ hours: WeeklyHoursValue }), message: Message }).make({
	init: () => ({ hours: weekdays }),
	update: { Changed: ($, { hours }) => $.evolve({ hours }) },
	view: (h, model) => WeeklyHours(h, { label: "Deliver alerts", value: model.hours, firstDay: 1, onChange: (hours) => Message.Changed({ hours }) }),
})

describe("weekly hours in the browser", () => {
	const days = (root: TestHost.TestRoot<any, any, any, any>) => root.all(Locator.attr("aria-pressed")).map((n) => [n.attrs?.["aria-label"], n.attrs?.["aria-pressed"]])

	it("draws the week from its first day, each day a named toggle, and a click turns one on", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Harness, {})
				yield* TestHost.settle
				expect(days(root)).toEqual([["Monday", "true"], ["Tuesday", "true"], ["Wednesday", "true"], ["Thursday", "true"], ["Friday", "true"], ["Saturday", "false"], ["Sunday", "false"]])
				Locator.fire(root.get(Locator.attr("aria-label", "Saturday")), "click")
				yield* TestHost.settle
				expect(days(root)[5]).toEqual(["Saturday", "true"])
				expect(root.text()).not.toContain("Ends the next day")
			}),
		))

	it("says when the hours end the next day", async () => {
		const html = await ssr(Html.component({ name: "Night", model: Schema.Struct({}), message: Schema.Never }).make({
			init: () => ({}),
			update: ($) => $.model,
			view: (h) => WeeklyHours(h, { label: "Quiet hours", value: nights, onChange: () => undefined as never }),
		}), {})
		expect(textOf(html)).toContain("Ends the next day")
		expect(html).toContain("<legend")
	})
})
