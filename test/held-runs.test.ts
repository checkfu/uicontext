import { Effect, Layer } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { HeldRuns } from "../src/HeldRuns.ts"
import { HeldRunsEvents, HeldRunsMessage } from "../src/HeldRuns.core.ts"

// Runs an automation held while it was off: run them all, or discard them after a confirmation.

describe("held runs", () => {
	it("runs at once, asks before discarding, and waits while busy", () => {
		const s = Story.start(HeldRuns, { count: 2 })
		s.send(HeldRunsMessage.ClickedRun()).emitted(HeldRunsEvents.RequestedRun())
		s.send(HeldRunsMessage.ConfirmedDiscard())
		expect(s.model.confirming).toBe(false)
		s.send(HeldRunsMessage.ClickedDiscard())
		expect(s.model.confirming).toBe(true)
		s.send(HeldRunsMessage.ConfirmedDiscard()).emitted(HeldRunsEvents.RequestedDiscard())
		const busy = Story.start(HeldRuns, { count: 2, busy: true })
		busy.send(HeldRunsMessage.ClickedRun()).send(HeldRunsMessage.ClickedDiscard())
		expect(busy.current.emitted).toEqual([])
		expect(busy.model.confirming).toBe(false)
	})

	it("counts them and says why, and shows nothing when none are held", () =>
		Effect.runPromise(Effect.gen(function* () {
			const { html } = yield* HtmlServer.renderToHtml(HeldRuns, { count: 2, reason: "They arrived while the workflow was off.", oldest: "2 hours ago" })
			expect(html).toContain("2 runs held")
			expect(html).toContain("The oldest arrived 2 hours ago.")
			const none = yield* HtmlServer.renderToHtml(HeldRuns, { count: 0 })
			expect(none.html).not.toContain("held")
		})))

	it("runs a workflow's held events with the data they arrived with, or drops them", () =>
		Effect.runPromise(Effect.gen(function* () {
			const workflows = yield* Workflows
			expect((yield* workflows.held("churn-alert")).map((e) => e.label)).toEqual(["Kestrel Labs canceled", "Harbor Co canceled"])
			const ran = yield* workflows.runHeld("churn-alert", "2026-12-01T10:00:00Z")
			expect(ran).toHaveLength(2)
			const first = yield* workflows.run("churn-alert", ran[0]!.id)
			expect(first?.input.find((f) => f.path === "customer")?.value).toBe("Kestrel Labs")
			expect(yield* workflows.held("churn-alert")).toEqual([])
		}).pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0)))))))

	it("drops held events on request", () =>
		Effect.runPromise(Effect.gen(function* () {
			const workflows = yield* Workflows
			yield* workflows.discardHeld("churn-alert")
			expect(yield* workflows.held("churn-alert")).toEqual([])
			expect(yield* workflows.runs("churn-alert")).toEqual([])
		}).pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0)))))))
})
