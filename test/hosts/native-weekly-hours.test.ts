import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { WeeklyHours, type WeeklyHoursOptions, WeeklyHoursValue } from "../../src/native/WeeklyHours.ts"
import { themeSource } from "../../src/native/Theme.ts"
import type { WeeklyHoursOptions as WebWeeklyHoursOptions } from "../../src/WeeklyHours.ts"
import { type Accepts, parity, role, run } from "./native.ts"

// Weekly hours on a phone: a tap turns a day on or off; overnight hours say they end the next day.

parity<Accepts<Omit<WeeklyHoursOptions<never>, "testID">, WebWeeklyHoursOptions<never>>>(true)

const Message = UiSchema.TaggedEnum({ Changed: { hours: WeeklyHoursValue } })

const Harness = Native.component({
	name: "WeeklyHoursHarness",
	props: Schema.Struct({ from: Schema.String, to: Schema.String }),
	model: Schema.Struct({ hours: Schema.NullOr(WeeklyHoursValue) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ hours: null }),
	update: { Changed: ($, { hours }) => $.evolve({ hours }) },
	view: (h, model) =>
		WeeklyHours(h, {
			label: "Deliver alerts",
			value: model.hours ?? { days: [1, 2, 3, 4, 5], from: h.props.from, to: h.props.to },
			firstDay: 1,
			onChange: (hours) => Message.Changed({ hours }),
			testID: "hours",
		}),
})

describe("native weekly hours", () => {
	it("starts the week on its first day and turns a day on with a tap", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Harness, { from: "09:00", to: "17:00" })
				const days = play.root.all(Locator.make("days", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "checkbox")))
				expect(days.map((n) => n.props?.["accessibilityLabel"])).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"])
				yield* play.expect(role("checkbox", { name: "Sunday", checked: false })).toExist()
				yield* play.fire(Locator.testId("hours-day-0"), "press", { x: 0, y: 0 })
				yield* play.expect(role("checkbox", { name: "Sunday", checked: true })).toExist()
				yield* play.expect(Locator.text("Ends the next day")).toBeAbsent()
			}),
		))

	it("says when the hours end the next day", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Harness, { from: "22:00", to: "07:00" })
				yield* play.expect(Locator.text("Ends the next day")).toExist()
			}),
		))
})
