import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator, Story, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import * as Agent from "../src/agent/Agent.ts"
import { Approval, ApprovalEvents } from "../src/Approval.ts"
import { ApprovalLogic, ApprovalMessage, type ApprovalProps } from "../src/Approval.core.ts"
import { run } from "./kit-harness.ts"

// An approval card's one key: ⌘↵ (Ctrl+↵) gives the main answer while the card has focus. No key
// denies: Escape is what everyone presses to close a menu or a dialog, so on a card it answers
// nothing, or a reflex would refuse the question it meant to leave standing.

const props: ApprovalProps = {
	id: "refund-4471",
	title: "Refund order #4471",
	digest: "refund:4471",
	actor: { id: "scout", name: "Scout", kind: "agent" },
	fields: [{ label: "Amount", value: "$129.00" }],
	choices: [
		{ id: "deny", label: "Deny", answered: "Denied", dismiss: true },
		{ id: "approve", label: "Refund", answered: "Refunded", primary: true },
	],
	can: ["answer"],
	state: { _tag: "Pending" },
}

const card = HtmlLocator.role("region", { name: "Approval: Refund order #4471" })
const deny = HtmlLocator.role("button", { name: "Deny" })
const refund = HtmlLocator.role("button", { name: "Refund" })
const keycap = Locator.inside(refund, Locator.tag("kbd"))

describe("an approval card's keys", () => {
	it("gives the main answer on ⌘↵, and only while an answer may go", () => {
		const s = Story.start(ApprovalLogic, props)
		s.send(ApprovalMessage.PressedModEnter())
		expect(s.model).toEqual({ chosen: "approve" })
		s.emitted(ApprovalEvents.RequestedPick({ choice: "approve" }))
		// while the answer travels there is nothing to answer
		const busy = Story.start(ApprovalLogic, { ...props, outcome: { _tag: "Pending", request: "refund-4471" } })
		busy.send(ApprovalMessage.PressedModEnter())
		expect(busy.model).toEqual({ chosen: null })
		expect(busy.current.emitted).toEqual([])
		// and with no main choice offered, no key gives one
		const plain = Story.start(ApprovalLogic, { ...props, choices: [{ id: "deny", label: "Deny" }] })
		plain.send(ApprovalMessage.PressedModEnter())
		expect(plain.model).toEqual({ chosen: null })
		expect(plain.current.emitted).toEqual([])
	})

	it("answers nothing on Escape: the question stands, and ⌘↵ still gives the main answer", () => {
		const s = HtmlScene.start(Approval, { ...props, listed: true })
		// Escape from the card, and from a button inside it, reaches no handler at all
		s.keydown(card, "Escape").expectIgnored().expectDefaultPrevented(false)
		s.keydown(refund, "Escape").expectIgnored()
		// the card still asks, naming one key on itself and on the main button alone
		s.expect(deny).toExist().expect(refund).toExist().expect(card).toHaveAttribute("aria-keyshortcuts", "Meta+Enter")
			.expect(deny).toHaveAttribute("aria-keyshortcuts", false)
			.expect(refund).toHaveAttribute("aria-keyshortcuts", "Meta+Enter")
		// the dismissing choice carries no keycap, the main one keeps its
		s.expect(Locator.inside(deny, Locator.tag("kbd"))).toBeAbsent().expect(keycap).toExist()
		s.keydown(refund, "Enter", { meta: true }).emitted(ApprovalEvents.RequestedPick({ choice: "approve" }))
	})

	it("leaves its Model alone on Escape through a real mount, and changes it for the main answer", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Approval, { ...props, listed: true }).pipe(
					Effect.provide(Layer.succeed(Agent.AgentRegistry, Agent.makeRegistry())),
				)
				yield* TestHost.settle
				const focused = root.get(Locator.attr("aria-label", "Approval: Refund order #4471"))
				Locator.fire(focused, "keydown", { key: "Escape", shift: false, ctrl: false, meta: false, alt: false })
				yield* TestHost.settle
				expect(root.model()).toEqual({ chosen: null })
				expect(root.emitted).toEqual([])
				Locator.fire(focused, "keydown", { key: "Enter", shift: false, ctrl: false, meta: true, alt: false })
				yield* TestHost.settle
				expect(root.model()).toEqual({ chosen: "approve" })
				expect(root.emitted).toEqual([ApprovalEvents.RequestedPick({ choice: "approve" })])
			}),
		))
})
