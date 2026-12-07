import { TestDevice } from "@effect/ui-native/testing"
import { RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, it } from "vitest"
import { me, queueOrder, statusLabel } from "../../src/templates/helpdesk/domain/Helpdesk.ts"
import { HelpdeskNative } from "../../src/templates/helpdesk/native/App.ts"
import { HelpdeskRoute } from "../../src/templates/helpdesk/routes.ts"
import { Helpdesk } from "../../src/templates/helpdesk/services/Helpdesk.ts"
import { sampleNow } from "../../src/templates/shared/clock.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { role } from "./native.ts"

// The business templates on a phone, driven as a person would: the screens over the browser's
// routes, queries and sample services, on a native stack.

const fast = Layer.succeed(SampleLatency, 0)

const layers = (routes: Parameters<typeof RouterStack.layer>[0]) => Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer(routes), fast)

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<ReturnType<typeof layers>>>, routes: Parameters<typeof RouterStack.layer>[0]) =>
	effect.pipe(Effect.scoped, Effect.provide(layers(routes)), Effect.runPromise)

const press = { x: 0, y: 0 }

describe("helpdesk on native", () => {
	/** the queue's first ticket, as the sample service starts */
	const first = Effect.gen(function* () {
		const desk = yield* Helpdesk
		return queueOrder("unassigned", yield* desk.tickets, me.id, sampleNow)[0]!
	}).pipe(Effect.provide(Helpdesk.sample.pipe(Layer.provide(fast))), Effect.runPromise)

	it("opens a ticket, sets it Pending, and replies", async () => {
		const ticket = await first
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(HelpdeskNative, RouterStack.props(HelpdeskRoute))
				yield* play.fire(Locator.testId(`ticket-row-${ticket.id}`), "press", press)
				yield* play.expect(role("heading", { name: `#${ticket.id}` })).toExist()
				yield* play.expect(Locator.text(ticket.subject)).toExist()
				yield* play.expect(role("button", { name: `Status: ${statusLabel(ticket.status)}` })).toExist()
				yield* play.fire(Locator.testId("detail-status"), "press", press)
				yield* play.fire(role("radio", { name: "Pending" }), "press", press)
				yield* play.expect(role("button", { name: "Status: Pending" })).toExist()
				yield* play.fire(Locator.testId("reply-field"), "input", { value: "Thanks, looking into it now." })
				yield* play.fire(Locator.testId("send-reply"), "press", press)
				yield* play.expect(Locator.text("Reply sent")).toExist()
				yield* play.expect(Locator.text("Thanks, looking into it now.")).toExist()
			}),
			{ routes: HelpdeskRoute },
		)
	})
})
