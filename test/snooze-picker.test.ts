import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { SnoozePicker } from "../src/SnoozePicker.ts"
import { run } from "./kit-harness.ts"
import { parseSnooze } from "../src/dates/Snooze.ts"
import { enterPick, snoozeRows } from "../src/SnoozePicker.core.ts"

const now = "2026-12-09T22:10" as const
const say = (key: string) => key.replace("snoozePicker.", "")

describe("parseSnooze", () => {
	it.each([
		["4 pm", "2026-12-10T16:00"],
		["11pm", "2026-12-09T23:00"],
		["in 2 hours", "2026-12-10T00:10"],
		["an hour", "2026-12-09T23:10"],
		["30 min", "2026-12-09T22:40"],
		["tomorrow", "2026-12-10T09:00"],
		["next week", "2026-12-14T09:00"],
		["in 5 weeks", "2027-01-13T09:00"],
		["tomorrow 4pm", "2026-12-10T16:00"],
		["fri at 9:30", "2026-12-11T09:30"],
		["dec 20", "2026-12-20T09:00"],
		["until monday", "2026-12-14T09:00"],
	])("reads %s", (words, until) => {
		expect(parseSnooze(words, { now })).toBe(until)
	})

	it.each(["", "4", "yesterday", "after lunch", "25:00"])("won't read %j", (words) => {
		expect(parseSnooze(words, { now })).toBeNull()
	})

	it("brings a day back at the morning hour it's given", () => {
		expect(parseSnooze("tomorrow", { now, morning: "07:30" })).toBe("2026-12-10T07:30")
	})
})

describe("snoozeRows", () => {
	it("lists the quick picks with their times, in order", () => {
		const rows = snoozeRows({ text: "", now, locale: "en-US" }, say)
		expect(rows.map((r) => r.label)).toEqual(["inHour", "inHours", "tomorrow", "nextWeek", "inMonth"])
		expect(rows[2]!.until).toBe("2026-12-10T09:00")
		expect(rows[2]!.when).toContain("Dec 10")
		expect(enterPick(rows, "")).toBe("2026-12-09T23:10")
	})

	it("puts what was typed first, and Enter takes it", () => {
		const rows = snoozeRows({ text: "fri 9:30", now, locale: "en-US" }, say)
		expect(rows[0]).toMatchObject({ key: "typed", label: "fri 9:30", until: "2026-12-11T09:30" })
		expect(enterPick(rows, "fri 9:30")).toBe("2026-12-11T09:30")
	})

	it("picks nothing on Enter while the words don't read", () => {
		const rows = snoozeRows({ text: "after lunch", now }, say)
		expect(rows[0]!.key).not.toBe("typed")
		expect(enterPick(rows, "after lunch")).toBeNull()
	})

	it("takes the app's own picks and drops one already past", () => {
		const rows = snoozeRows({ text: "", now, presets: [{ label: "Next cycle", until: "2026-12-21T09:00" }, { label: "Earlier", until: "2026-12-01T09:00" }] }, say)
		expect(rows.map((r) => r.label)).toEqual(["Next cycle"])
	})
})

const Message = UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Snoozed: { until: Schema.String } })

const Host = Html.component({
	name: "SnoozeHost",
	model: Schema.Struct({ text: Schema.String, until: Schema.String }),
	message: Message,
}).make({
	init: () => ({ text: "", until: "" }),
	update: { Typed: ($, { text }) => $.evolve({ text }), Snoozed: ($, { until }) => $.evolve({ until }) },
	view: (h, model) =>
		h.div.children(
			SnoozePicker(h, { now, locale: "en-US", text: model.text, onText: (text) => Message.Typed({ text }), onChange: (until) => Message.Snoozed({ until }) }),
			h.output.children(model.until),
		),
})

describe("SnoozePicker", () => {
	it("picks a quick pick, and Enter takes typed words", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				const output = () => Locator.textOf(root.get(Locator.tag("output")))
				Locator.fire(root.all(Locator.tag("button")).find((b) => Locator.textOf(b).startsWith("Tomorrow"))!, "click")
				yield* TestHost.settle
				expect(output()).toBe("2026-12-10T09:00")
				const field = root.get(Locator.tag("input"))
				Locator.fire(field, "input", { value: "after lunch" })
				yield* TestHost.settle
				expect(root.text()).toContain("Not a time yet")
				Locator.fire(field, "keydown", { key: "Enter" })
				yield* TestHost.settle
				expect(output()).toBe("2026-12-10T09:00")
				Locator.fire(field, "input", { value: "fri 9:30" })
				yield* TestHost.settle
				Locator.fire(field, "keydown", { key: "Enter" })
				yield* TestHost.settle
				expect(output()).toBe("2026-12-11T09:30")
			}),
		))
})
