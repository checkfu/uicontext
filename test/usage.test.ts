import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	limitProblem,
	UsageLimit,
	UsageLimitEvents,
	UsageLimitMessage,
	UsageMeter,
	usageLevel,
	usageText,
} from "../src/Usage.ts"
import { run, ssr, textOf, withAgent } from "./kit-harness.ts"

/** The editor for people who can edit; "request more" for people who can't. */
const withRequest = <P extends object>(canEdit: boolean, sent: boolean, props: P) =>
	canEdit ? props : { ...props, request: { label: "Request more", sent } }

const PageMessage = UiSchema.TaggedEnum({
	UpdatedLimit: { limit: Schema.Number },
	ClearedLimit: {},
	Requested: {},
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ canEdit: Schema.Boolean }),
	model: Schema.Struct({ limit: Schema.NullOr(Schema.Number), requested: Schema.Boolean }),
	message: PageMessage,
}).make({
	init: () => ({ limit: 2000, requested: false }),
	update: {
		UpdatedLimit: ($, { limit }) => $.evolve({ limit }),
		ClearedLimit: ($) => $.evolve({ limit: null }),
		Requested: ($) => $.evolve({ requested: true }),
	},
	view: (h, model) =>
		UsageLimit(h, {
			props: withRequest(h.props.canEdit, model.requested, {
				agentId: "tasks",
				label: "Tasks",
				used: 1700,
				limit: model.limit,
				unit: "tasks",
				period: "this month",
				atLimit: "New runs pause until the 1st.",
				can: h.props.canEdit ? ["edit", "clear"] : [],
				max: 500000,
			}),
			onEmit: {
				RequestedLimit: ({ limit }) => PageMessage.UpdatedLimit({ limit }),
				RequestedClearLimit: () => PageMessage.ClearedLimit(),
				RequestedMore: () => PageMessage.Requested(),
			},
		}),
})

const props = {
	label: "Spend",
	used: 40,
	limit: 100,
	unit: "USD",
	can: ["edit", "clear"] as const,
	min: 10,
	max: 1000,
	step: 5,
}

describe("K-USAGE", () => {
	it("knows where usage stands", () => {
		expect(usageLevel({ used: 10, limit: null })).toBe("unlimited")
		expect(usageLevel({ used: 10, limit: 100 })).toBe("under")
		expect(usageLevel({ used: 80, limit: 100 })).toBe("near")
		expect(usageLevel({ used: 74, limit: 100, warnAt: 0.75 })).toBe("under")
		expect(usageLevel({ used: 100, limit: 100 })).toBe("at")
		expect(usageLevel({ used: 140, limit: 100 })).toBe("over")
		expect(usageText({ used: 1240, limit: 2000, unit: "tasks", period: "this month" })).toBe(
			"1,240 of 2,000 tasks this month",
		)
		expect(usageText({ used: 12, limit: null, unit: "credits" })).toBe("12 credits · no limit")
		// money reads with its symbol, and the unit gives way to it
		expect(usageText({ used: 53.47, limit: 100, unit: "USD", currency: "USD", period: "this month" })).toBe("$53.47 of $100.00 this month")
		expect(usageText({ used: 5, limit: null, unit: "USD", currency: "USD" })).toBe("$5.00 · no limit")
	})

	it("renders a native meter with the figures and what happens at the limit", async () => {
		const Meter = Html.component({ name: "Meter", model: Schema.Null, message: Schema.Never }).make({
			init: () => null,
			update: {},
			view: (h) =>
				UsageMeter(h, {
					label: "Activity",
					used: 1640,
					limit: 1500,
					unit: "activities",
					held: 20,
					resets: "Resets Dec 1",
					atLimit: "A run that already started is allowed to finish.",
				}),
		})
		const html = await ssr(Meter, {})
		expect(html).toMatch(/<meter [^>]*max="1500"[^>]*value="1500"/)
		expect(html).toContain('aria-valuetext="1,640 of 1,500 activities"')
		expect(textOf(html)).toContain("Over the limit by 140")
		expect(textOf(html)).toContain("20 activities on hold")
		expect(textOf(html)).toContain("A run that already started is allowed to finish.")
	})

	it("settles from the app's outcome: pending says Saving…, a refusal says why", async () => {
		const pending = textOf(await ssr(UsageLimit, { ...props, outcome: { _tag: "Pending", request: "limit" } }))
		expect(pending).toContain("Saving…")
		const refused = textOf(
			await ssr(UsageLimit, { ...props, outcome: { _tag: "Refused", request: "limit", reason: "Only owners raise limits." } }),
		)
		expect(refused).toContain("Only owners raise limits.")
		expect(refused).not.toContain("Saving…")
	})

	it("checks a new limit against its bounds and step", () => {
		expect(limitProblem(props, 50)).toBeUndefined()
		expect(limitProblem(props, 5)).toBe("The limit can't be below 10.")
		expect(limitProblem(props, 2000)).toBe("The limit can't be above 1,000.")
		expect(limitProblem(props, 52)).toBe("Use a multiple of 5.")
		expect(limitProblem(props, Number.NaN)).toBe("Enter a number.")
	})

	it("story: edit, refuse a bad value inline, then request the new limit", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(UsageLimit, props)
					s.send(UsageLimitMessage.ClickedEdit())
					expect(s.model).toEqual({ editing: true, draft: "100", error: null })
					s.send(UsageLimitMessage.SubmittedLimit({ limit: 5 }))
					expect(s.model.error).toBe("The limit can't be below 10.")
					s.send(UsageLimitMessage.UpdatedDraft({ value: "250" }))
					expect(s.model.error).toBeNull()
					s.send(UsageLimitMessage.SubmittedLimit({ limit: 250 })).emitted(
						UsageLimitEvents.RequestedLimit({ limit: 250 }),
					)
					expect(s.model.editing).toBe(false)
					s.send(UsageLimitMessage.ClickedClearLimit()).emitted(UsageLimitEvents.RequestedClearLimit())
				}),
			),
		))

	it("story: nothing is sent while a change is pending, or by someone who can't edit", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					// the end check fails on any event not acknowledged
					const pending = yield* Story.make(UsageLimit, { ...props, outcome: { _tag: "Pending", request: "limit" } as const })
					pending.send(UsageLimitMessage.SubmittedLimit({ limit: 200 }))
					pending.send(UsageLimitMessage.ClickedClearLimit())
					const viewer = yield* Story.make(UsageLimit, { ...props, can: [] })
					viewer.send(UsageLimitMessage.ClickedEdit())
					expect(viewer.model.editing).toBe(false)
					viewer.send(UsageLimitMessage.SubmittedLimit({ limit: 200 }))
				}),
			),
		))

	it("agents set a limit only by naming the current one, and it settles when the app's value comes back", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act, root } = yield* withAgent(
					Page,
					{ canEdit: true },
					{ allow: ["UsageLimit.*"], confirm: true },
				)
				const before = yield* snapshot("tasks")
				expect(before.state).toMatchObject({ used: 1700, limit: 2000, level: "near", unit: "tasks" })
				expect(before.actions).toEqual([
					{ name: "SubmittedLimit", consequential: true, target: { limit: 2000 } },
					{ name: "ClickedClearLimit", consequential: true, target: { limit: 2000 } },
				])
				const stale = yield* act([
					{ id: "tasks", action: "SubmittedLimit", input: { limit: 3000 }, target: { limit: 1 } },
				])
				expect(stale.results[0].error).toContain("changed since your snapshot")
				const bad = yield* act([
					{ id: "tasks", action: "SubmittedLimit", input: { limit: 900000 }, target: { limit: 2000 } },
				])
				expect(bad.results[0].error).toBe("The limit can't be above 500,000.")
				const done = yield* act([
					{ id: "tasks", action: "SubmittedLimit", input: { limit: 3000 }, target: { limit: 2000 } },
				])
				expect(done.results[0].after).toMatchObject({ limit: 3000, level: "under" })
				yield* TestHost.settle
				expect(root.text()).toContain("1,700 of 3,000 tasks this month")
				const cleared = yield* act([{ id: "tasks", action: "ClickedClearLimit", target: { limit: 3000 } }])
				expect(cleared.results[0].after).toMatchObject({ limit: null, level: "unlimited" })
			}),
		))

	it("the default policy refuses a limit change from an agent; people who can't edit can only request more", () =>
		run(
			Effect.gen(function* () {
				const editor = yield* withAgent(Page, { canEdit: true }, { allow: ["UsageLimit.*"] })
				const refused = yield* editor.act([
					{ id: "tasks", action: "SubmittedLimit", input: { limit: 3000 }, target: { limit: 2000 } },
				])
				expect(refused.results[0].error).toContain("needs a person to confirm")
			}),
		).then(() =>
			run(
				Effect.gen(function* () {
					const { snapshot, act } = yield* withAgent(Page, { canEdit: false }, { allow: ["UsageLimit.*"] })
					expect((yield* snapshot("tasks")).actions).toEqual([{ name: "ClickedRequestMore" }])
					yield* act([{ id: "tasks", action: "ClickedRequestMore" }])
					yield* TestHost.settle
					expect((yield* snapshot("tasks")).actions).toEqual([])
				}),
			),
		))
})
