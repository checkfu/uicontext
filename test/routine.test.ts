import { UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"
import { RoutineCard, RoutineCardEvents, type RoutineCardProps } from "../src/Routine.ts"
import { formatDateTime } from "../src/domain/Time.ts"

const base: RoutineCardProps = {
	id: "r1",
	title: "Morning digest",
	trigger: { kind: "schedule", text: "Every weekday at 9am", parsed: "Mon–Fri 09:00" },
	state: "active",
	nextRun: "2026-12-01T14:00:00Z",
	timeZone: "America/New_York",
	locale: "en-US",
	timeZones: ["America/New_York", "Europe/London"],
	can: ["pause", "resume", "test", "reschedule", "delete"],
}

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))
const isPreviewRequest = (event: typeof RoutineCardEvents.Type):
	event is Extract<typeof RoutineCardEvents.Type, { readonly _tag: "RequestedPreview" }> =>
	event._tag === "RequestedPreview"


describe("RoutineCard", () => {
	it("opts into distinguishing otherwise identical dates across years", () => {
		const zone = { locale: "en-US", timeZone: "America/Los_Angeles" }
		const iso = (year: number) => `${year}-08-15T12:00:00.000Z`
		expect(formatDateTime(iso(2028), zone, { zone: true })).toBe(formatDateTime(iso(2090), zone, { zone: true }))
		expect(formatDateTime(iso(2028), zone, { zone: true, year: true })).toMatch(/2028.*5:00 AM PDT/u)
		expect(formatDateTime(iso(2090), zone, { zone: true, year: true })).toMatch(/2090.*5:00 AM PDT/u)
	})

	it("shows the selected year format in next run, history and schedule preview", () =>
		run(Effect.gen(function* () {
			const past = "2028-08-15T12:00:00.000Z"
			const future = "2090-08-15T12:00:00.000Z"
			const root = yield* TestHost.mount(RoutineCard, {
				...base,
				timeZone: "America/Los_Angeles",
				showYear: true,
				nextRun: future,
				lastResults: [{ id: "last", at: past, status: "succeeded" }],
				preview: { text: base.trigger.text, nextRuns: [past, future] },
			})
			yield* TestHost.settle
			expect(root.text()).toMatch(/2090.*5:00 AM PDT/u)
			expect(root.text()).toMatch(/2028.*5:00 AM/u)
			root.send({ _tag: "ClickedEditSchedule" })
			yield* TestHost.settle
			expect(root.text()).toMatch(/2028.*5:00 AM PDT/u)
		})))

	it("keeps the schedule draft when rescheduling is revoked", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(RoutineCard, base)
				s.send({ _tag: "ClickedEditSchedule" }).emitted(
					RoutineCardEvents.RequestedPreview({ id: "r1", text: "Every weekday at 9am", timeZone: "America/New_York" }),
				)
				s.send({ _tag: "UpdatedSchedule", text: "every hour" }).emitted(
					RoutineCardEvents.RequestedPreview({ id: "r1", text: "every hour", timeZone: "America/New_York" }),
				)
				s.props({ ...base, can: [] })
				s.send({ _tag: "SubmittedSchedule" })
				expect(s.model.editing).toBe(true)
				expect(s.model.draft).toBe("every hour")
				s.props(base)
				s.send({ _tag: "SubmittedSchedule" }).emitted(
					RoutineCardEvents.RequestedReschedule({ id: "r1", text: "every hour", timeZone: "America/New_York" }),
				)
			}),
		))

	it("asks to pause, test and reschedule, and previews what's typed", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(RoutineCard, base)
				s.send({ _tag: "ClickedPause" }).emitted(RoutineCardEvents.RequestedPause({ id: "r1" }))
				s.send({ _tag: "ClickedTest" }).emitted(RoutineCardEvents.RequestedTest({ id: "r1" }))
				s.send({ _tag: "ClickedEditSchedule" }).emitted(
					RoutineCardEvents.RequestedPreview({ id: "r1", text: "Every weekday at 9am", timeZone: "America/New_York" }),
				)
				s.send({ _tag: "UpdatedSchedule", text: "every hour" }).emitted(
					RoutineCardEvents.RequestedPreview({ id: "r1", text: "every hour", timeZone: "America/New_York" }),
				)
				s.send({ _tag: "PickedTimeZone", timeZone: "Europe/London" }).emitted(
					RoutineCardEvents.RequestedPreview({ id: "r1", text: "every hour", timeZone: "Europe/London" }),
				)
				s.send({ _tag: "SubmittedSchedule" }).emitted(
					RoutineCardEvents.RequestedReschedule({ id: "r1", text: "every hour", timeZone: "Europe/London" }),
				)
				expect(s.model.editing).toBe(false)
			}),
		))

	it("won't save a schedule the app's preview refused", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(RoutineCard, {
					...base,
					preview: { text: "every minute", nextRuns: [], error: "Routines can run at most every hour." },
				})
				s.send({ _tag: "ClickedEditSchedule" }).emitted(
					RoutineCardEvents.RequestedPreview({ id: "r1", text: "Every weekday at 9am", timeZone: "America/New_York" }),
				)
				s.send({ _tag: "UpdatedSchedule", text: "every minute" }).emitted(
					RoutineCardEvents.RequestedPreview({ id: "r1", text: "every minute", timeZone: "America/New_York" }),
				)
				s.send({ _tag: "SubmittedSchedule" })
				expect(s.model.editing).toBe(true)
			}),
		))

	it("uses only the current required preview for both the display and Save", () =>
		run(Effect.gen(function* () {
			const props = { ...base, requirePreview: true }
			const root = yield* TestHost.mount(RoutineCard, props)
			root.send({ _tag: "ClickedEditSchedule" })
			yield* TestHost.settle
			root.send({ _tag: "SubmittedSchedule" })
			yield* TestHost.settle
			expect(root.emitted.some(({ _tag }) => _tag === "RequestedReschedule")).toBe(false)
			const first = root.emitted.find(isPreviewRequest)
			if (first?.request === undefined) throw new Error("Expected the initial preview request")

			root.send({ _tag: "PickedTimeZone", timeZone: "Europe/London" })
			yield* TestHost.settle
			const london = root.emitted.findLast(isPreviewRequest)
			if (london?.request === undefined) throw new Error("Expected a new preview request for London")
			expect(london.request).not.toBe(first.request)
			root.setProps({ ...props, preview: { text: london.text, request: london.request, nextRuns: [], error: "London refused" } })
			yield* TestHost.settle
			root.setProps({ ...props, preview: { text: first.text, request: first.request, nextRuns: [], parsed: "Stale New York result" } })
			yield* TestHost.settle
			expect(root.text()).toContain("London refused")
			expect(root.text()).not.toContain("Stale New York result")
			root.send({ _tag: "SubmittedSchedule" })
			yield* TestHost.settle
			expect(root.emitted.some(({ _tag }) => _tag === "RequestedReschedule")).toBe(false)

			root.send({ _tag: "UpdatedSchedule", text: "Every day at 8am" })
			yield* TestHost.settle
			const next = root.emitted.findLast(isPreviewRequest)
			if (next?.request === undefined) throw new Error("Expected a new preview request for the edited text")
			expect(root.text()).toContain("Checking schedule")
			root.setProps({ ...props, preview: { text: next.text, request: next.request, nextRuns: [], parsed: "Current London result" } })
			yield* TestHost.settle
			root.setProps({ ...props, preview: { text: london.text, request: london.request, nextRuns: [], error: "Stale London refusal" } })
			yield* TestHost.settle
			expect(root.text()).toContain("Current London result")
			expect(root.text()).not.toContain("Stale London refusal")
			root.send({ _tag: "SubmittedSchedule" })
			yield* TestHost.settle
			expect(root.emitted.filter(({ _tag }) => _tag === "RequestedReschedule")).toEqual([
				RoutineCardEvents.RequestedReschedule({ id: base.id, text: next.text, timeZone: "Europe/London" }),
			])
		})))

	it("issues distinct previews for the same text and zone after a round trip and reopen", () =>
		run(Effect.gen(function* () {
			const props = { ...base, requirePreview: true }
			const root = yield* TestHost.mount(RoutineCard, props)
			root.send({ _tag: "ClickedEditSchedule" })
			yield* TestHost.settle
			root.send({ _tag: "PickedTimeZone", timeZone: "Europe/London" })
			yield* TestHost.settle
			root.send({ _tag: "PickedTimeZone", timeZone: base.timeZone })
			yield* TestHost.settle
			root.send({ _tag: "ClickedCancelEdit" })
			yield* TestHost.settle
			root.send({ _tag: "ClickedEditSchedule" })
			yield* TestHost.settle
			const previews = root.emitted.filter(isPreviewRequest)
			expect(previews).toHaveLength(4)
			expect(previews.every(({ request }) => typeof request === "string")).toBe(true)
			expect(new Set(previews.map(({ request }) => request)).size).toBe(4)
			const old = previews.at(-2)!
			const latest = previews.at(-1)!
			expect(old.text).toBe(latest.text)
			expect(old.timeZone).toBe(latest.timeZone)
			root.setProps({ ...props, preview: { text: latest.text, request: latest.request, nextRuns: [], parsed: "Reopened preview" } })
			yield* TestHost.settle
			root.setProps({ ...props, preview: { text: old.text, request: old.request, nextRuns: [], error: "Earlier visit's refusal" } })
			yield* TestHost.settle
			expect(root.text()).toContain("Reopened preview")
			expect(root.text()).not.toContain("Earlier visit's refusal")
			root.send({ _tag: "SubmittedSchedule" })
			yield* TestHost.settle
			expect(root.emitted.at(-1)).toEqual(
				RoutineCardEvents.RequestedReschedule({ id: base.id, text: latest.text, timeZone: latest.timeZone }),
			)
		})))

	it("requests a fresh response when restoring an unanswered schedule preview", () => {
		const props = { ...base, requirePreview: true }
		const original = Story.start(RoutineCard, props)
		original.send({ _tag: "ClickedEditSchedule" })
		const earlier = original.model.previewRequest
		if (earlier === null) throw new Error("Expected an unanswered request")
		original.emitted(RoutineCardEvents.RequestedPreview({ id: base.id, text: base.trigger.text, timeZone: base.timeZone, request: earlier }))

		const save = RoutineCard.definition.restore
		if (typeof save !== "function") throw new Error("Expected a history snapshot")
		const snapshot = Schema.decodeUnknownSync(RoutineCard.model)(save(original.model, props))
		expect(snapshot.editing).toBe(true)
		expect(snapshot.draft).toBe(base.trigger.text)
		expect(snapshot.previewRequest).toBeNull()
		const restored = Story.start(RoutineCard, props).given(snapshot).send({ _tag: "RefreshPreview" })
		const current = restored.model.previewRequest
		if (current === null) throw new Error("Expected the restored request")
		expect(current).not.toBe(earlier)
		restored.emitted(RoutineCardEvents.RequestedPreview({ id: base.id, text: base.trigger.text, timeZone: base.timeZone, request: current }))
		restored.send({ _tag: "ReceivedPreview", preview: { text: base.trigger.text, request: earlier, nextRuns: [] } })
		restored.send({ _tag: "SubmittedSchedule" })
		expect(restored.model.editing).toBe(true)
	})

	it("deletes only after the person confirms", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(RoutineCard, base)
				s.send({ _tag: "ClickedDelete" })
				expect(s.model.confirming).toBe(true)
				s.send({ _tag: "ClickedCancelDelete" })
				s.send({ _tag: "ConfirmedDelete" })
				s.send({ _tag: "ClickedDelete" })
				s.send({ _tag: "ConfirmedDelete" }).emitted(RoutineCardEvents.RequestedDelete({ id: "r1" }))
			}),
		))

	it("does nothing while read-only, ended, or busy", () =>
		scoped(
			Effect.gen(function* () {
				for (const props of [
					{ ...base, readOnly: "Only the owner changes this routine" },
					{ ...base, outcome: { _tag: "Pending" as const, request: "pause" } },
				]) {
					const s = yield* Story.make(RoutineCard, props)
					s.send({ _tag: "ClickedPause" }).send({ _tag: "ClickedTest" }).send({ _tag: "ClickedDelete" })
					expect(s.model.confirming).toBe(false)
				}
				const ended = yield* Story.make(RoutineCard, { ...base, state: "ended" })
				ended.send({ _tag: "ClickedTest" }).send({ _tag: "ClickedEditSchedule" })
				expect(ended.model.editing).toBe(false)
			}),
		))

	it("answers a proposed routine", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(RoutineCard, { ...base, state: "proposed", can: ["approve", "decline"] })
				s.send({ _tag: "ClickedPause" })
				s.send({ _tag: "ClickedApprove" }).emitted(RoutineCardEvents.RequestedApprove({ id: "r1" }))
			}),
		))

	it("renders the trigger, the parsed schedule and the next run in the person's time zone on the server", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(RoutineCard, {
					...base,
					state: "paused",
					pausedReason: "Paused after 3 failures in a row",
					lastResults: [
						{ id: "x1", at: "2026-11-28T14:00:00Z", status: "failed", reason: "Timed out", href: "/runs/x1" },
					],
				})
				expect(html).toContain("<article")
				expect(html).toContain("Every weekday at 9am")
				expect(html).toContain("Mon–Fri 09:00")
				expect(html).toContain('datetime="2026-12-01T14:00:00Z"')
				expect(html).toContain("Tue, Dec 1, 9:00 AM EST")
				expect(html).toContain("Paused after 3 failures in a row")
				expect(html).toContain(">Resume<")
				expect(html).not.toContain(">Pause<")
				expect(html).toContain('href="/runs/x1"')
			}),
		))

	it("says Pause and Resume in the product's words", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const labels = { pause: "Turn off", resume: "Turn on" }
				const on = (yield* HtmlServer.renderToHtml(RoutineCard, { ...base, labels })).html
				const off = (yield* HtmlServer.renderToHtml(RoutineCard, { ...base, state: "paused", labels })).html
				expect(on).toContain(">Turn off<")
				expect(on).not.toContain(">Pause<")
				expect(off).toContain(">Turn on<")
			}),
		))
})

// The contract, through the page tools.

const PageMessage = UiSchema.TaggedEnum({
	Paused: { id: Schema.String },
	Rescheduled: { text: Schema.String },
	Deleted: { id: Schema.String },
})

const Page = Html.component({
	name: "Page",
	model: Schema.Struct({ state: Schema.Literals(["active", "paused"]), text: Schema.String, deleted: Schema.Boolean }),
	message: PageMessage,
}).make({
	init: () => ({ state: "active" as const, text: base.trigger.text, deleted: false }),
	update: {
		Paused: ($) => $.evolve({ state: "paused" }),
		Rescheduled: ($, { text }) => $.evolve({ text }),
		Deleted: ($) => $.evolve({ deleted: true }),
	},
	view: (h, model) =>
		h.div.children(
			!model.deleted &&
				RoutineCard(h, {
					key: "r1",
					props: { ...base, state: model.state, trigger: { kind: "schedule", text: model.text } },
					onEmit: {
						RequestedPause: ({ id }) => PageMessage.Paused({ id }),
						RequestedResume: () => undefined,
						RequestedTest: () => undefined,
						RequestedApprove: () => undefined,
						RequestedDecline: () => undefined,
						RequestedPreview: () => undefined,
						RequestedReschedule: ({ text }) => PageMessage.Rescheduled({ text }),
						RequestedDelete: ({ id }) => PageMessage.Deleted({ id }),
					},
				}),
			h.output.children(`${model.state}|${model.text}|${model.deleted}`),
		),
})

const setup = Effect.gen(function* () {
	const registry = Agent.makeRegistry()
	const tools = makeTools({
		registry,
		allow: { actions: ["RoutineCard.*"] },
		policy: { decide: () => Effect.succeed("allow") },
	})
	const call = (name: string, input: any) =>
		Effect.promise(() =>
			tools.find((t) => t.name === name)!.execute(input, new AbortController().signal),
		) as Effect.Effect<any>
	const root = yield* TestHost.mount(Page, {}).pipe(Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)))
	yield* TestHost.settle
	return { root, call }
})

const run = <A, E>(effect: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

describe("RoutineCard's agent contract", () => {
	it("shows the routine and only the actions its state allows", () =>
		run(
			Effect.gen(function* () {
				const { call } = yield* setup
				const snap = yield* call("page_snapshot", {})
				const card = snap.components[0]
				expect(card.id).toBe("routine:r1")
				expect(card.state).toMatchObject({ state: "active", nextRun: "2026-12-01T14:00:00Z", editing: null })
				const names = card.actions.map((a: { name: string }) => a.name)
				expect(names).toContain("ClickedPause")
				expect(names).not.toContain("ClickedResume")
				expect(names).not.toContain("ConfirmedDelete")
			}),
		))

	it("pauses and reschedules through the same messages a person sends", () =>
		run(
			Effect.gen(function* () {
				const { call, root } = yield* setup
				const paused = yield* call("page_act", { steps: [{ id: "routine:r1", action: "ClickedPause" }] })
				expect(paused.results[0].error).toBeUndefined()
				const edited = yield* call("page_act", {
					steps: [
						{ id: "routine:r1", action: "ClickedEditSchedule" },
						{ id: "routine:r1", action: "UpdatedSchedule", input: { text: "every Monday at 8am" } },
						{ id: "routine:r1", action: "PickedTimeZone", input: { timeZone: "Mars/Olympus" } },
					],
				})
				expect(edited.results[2].error).toContain("isn't a time zone")
				const saved = yield* call("page_act", { steps: [{ id: "routine:r1", action: "SubmittedSchedule" }] })
				expect(saved.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(root.text()).toContain("paused|every Monday at 8am|false")
			}),
		))

	it("deletes only after opening the confirmation, against the named routine", () =>
		run(
			Effect.gen(function* () {
				const { call, root } = yield* setup
				const early = yield* call("page_act", {
					steps: [
						{
							id: "routine:r1",
							action: "ConfirmedDelete",
							target: { id: "r1", title: "Morning digest", state: "active" },
						},
					],
				})
				expect(early.results[0].error).toBeTypeOf("string")
				const stale = yield* call("page_act", {
					steps: [
						{ id: "routine:r1", action: "ClickedDelete" },
						{
							id: "routine:r1",
							action: "ConfirmedDelete",
							target: { id: "r1", title: "Morning digest", state: "paused" },
						},
					],
				})
				expect(stale.results[1].error).toContain("changed since your snapshot")
				const done = yield* call("page_act", {
					steps: [
						{
							id: "routine:r1",
							action: "ConfirmedDelete",
							target: { id: "r1", title: "Morning digest", state: "active" },
						},
					],
				})
				expect(done.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(root.text()).toContain("|true")
			}),
		))
})
