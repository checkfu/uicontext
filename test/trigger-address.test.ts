import { Effect, Layer } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { triggerAddressOf } from "../src/templates/automation-builder/domain/Workflow.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { TriggerAddress } from "../src/TriggerAddress.ts"
import { TriggerAddressEvents, TriggerAddressMessage } from "../src/TriggerAddress.core.ts"

// Where an automation listens: the address to copy, whether anything has arrived, and a new
// address, which asks first because the old one stops working.

const hook = { kind: "webhook" as const, address: "https://hooks.relay.example/w/orders" }

describe("trigger address", () => {
	it("asks before a new address, and only when there's one to replace", () => {
		const s = Story.start(TriggerAddress, { ...hook, rotatable: true })
		s.send(TriggerAddressMessage.ConfirmedNewAddress())
		expect(s.current.emitted).toEqual([])
		s.send(TriggerAddressMessage.ClickedNewAddress())
		expect(s.model.confirming).toBe(true)
		s.send(TriggerAddressMessage.CancelledNewAddress())
		expect(s.model.confirming).toBe(false)
		s.send(TriggerAddressMessage.ClickedNewAddress()).send(TriggerAddressMessage.ConfirmedNewAddress()).emitted(TriggerAddressEvents.RequestedNewAddress())
		const fixed = Story.start(TriggerAddress, hook)
		fixed.send(TriggerAddressMessage.ClickedNewAddress())
		expect(fixed.model.confirming).toBe(false)
	})

	it("shows the address with Copy, and says it's waiting until something arrives", () =>
		Effect.runPromise(Effect.gen(function* () {
			const { html } = yield* HtmlServer.renderToHtml(TriggerAddress, { ...hook, waiting: true })
			expect(html).toContain("https://hooks.relay.example/w/orders")
			expect(html).toContain("Copy the webhook address")
			expect(html).toContain("Waiting for the first request")
			const none = yield* HtmlServer.renderToHtml(TriggerAddress, { kind: "email", address: null, unavailable: "Email isn’t set up for this workspace." })
			expect(none.html).toContain("Email isn’t set up")
		})))

	it("gives a workflow's webhook or email trigger an address, and a new one on request", () =>
		Effect.runPromise(Effect.gen(function* () {
			const workflows = yield* Workflows
			const made = yield* workflows.useTemplate("store-orders", "sales")
			expect(triggerAddressOf(made, made.steps[0])).toEqual({ kind: "webhook", address: `https://hooks.relay.example/w/${made.id}` })
			const renewed = yield* workflows.newAddress(made.id)
			expect(triggerAddressOf(renewed, renewed.steps[0])?.address).toBe(`https://hooks.relay.example/w/${made.id}-2`)
			const mail = yield* workflows.useTemplate("billing-inbox", "operations")
			expect(triggerAddressOf(mail, mail.steps[0])).toEqual({ kind: "email", address: `${mail.id}@in.relay.example` })
			expect(triggerAddressOf(made, { ...made.steps[0]!, app: "forms" })).toBeNull()
		}).pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0)))))))
})
