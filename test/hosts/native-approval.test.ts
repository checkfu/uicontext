import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { ApprovalEvents, type ApprovalProps } from "../../src/Approval.core.ts"
import { Approval } from "../../src/native/Approval.ts"
import { role, run } from "./native.ts"

// The approval on a phone: the browser's core (../../src/Approval.core.ts), answered by touch.

const press = { x: 0, y: 0 }

const disabled = (name: string) =>
	Locator.make(`disabled ${name}`, (root) =>
		Locator.elements(root).filter((n) => n.props?.["role"] === "button" && n.props?.["accessibilityLabel"] === name && (n.props?.["accessibilityState"] as { disabled?: boolean } | undefined)?.disabled === true))

const props: ApprovalProps = {
	id: "a1",
	title: "Send the refund email",
	digest: "a1:email.send",
	actor: { id: "scout", name: "Scout", kind: "agent" },
	tool: "email.send",
	fields: [
		{ label: "To", value: "dana@example.com" },
		{ label: "Why", value: "The order arrived damaged." },
		{ label: "Body", value: "Hi Dana,\nYour refund is on its way.", kind: "long" },
	],
	choices: [
		{ id: "deny", label: "Deny", answered: "Denied", dismiss: true },
		{ id: "edit", label: "Edit first" },
		{ id: "approve", label: "Approve", answered: "Approved", primary: true },
	],
	can: ["answer"],
	expires: "Expires in 30 minutes",
	state: { _tag: "Pending" },
	locale: "en-US",
	timeZone: "UTC",
}

describe("approval on native", () => {
	it("shows who asks, the tool and the exact action, and answers with a press", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Approval, props)
				yield* play.expect(role("heading", { name: "Send the refund email" })).toExist()
				yield* play.expect(Locator.text("Scout wants to")).toExist()
				yield* play.expect(Locator.text("email.send")).toExist()
				yield* play.expect(Locator.text("The order arrived damaged.")).toExist()
				yield* play.expect(Locator.text("Expires in 30 minutes")).toExist()
				yield* play.fire(role("button", { name: "Edit first" }), "press", press)
				expect(play.root.emitted).toEqual([ApprovalEvents.RequestedPick({ choice: "edit" })])
			}),
		))

	it("says what to watch for on the card", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Approval, { ...props, warnings: ["It can't be unsent.", "It spends money."] })
				yield* play.expect(Locator.make("heads up", (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === "Heads up"))).toExist()
				yield* play.expect(Locator.text("It can't be unsent.")).toExist()
				yield* play.expect(Locator.text("It spends money.")).toExist()
			}),
		))

	it("holds the buttons while the answer travels, then shows a refusal and takes another answer", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Approval, props)
				yield* play.fire(role("button", { name: "Approve" }), "press", press)
				play.root.setProps({ ...props, outcome: { _tag: "Pending", request: "a1" } })
				yield* play.expect(role("button", { name: "Approve…" })).toExist()
				// the others wait until the app answers
				yield* play.expect(disabled("Deny")).toExist()
				expect(play.root.emitted).toEqual([ApprovalEvents.RequestedPick({ choice: "approve" })])
				play.root.setProps({ ...props, outcome: { _tag: "Refused", request: "a1", reason: "Refunds over $500 need a manager." } })
				yield* play.expect(role("alert", { name: "Refunds over $500 need a manager." })).toExist()
				yield* play.fire(role("button", { name: "Deny" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(ApprovalEvents.RequestedPick({ choice: "deny" }))
			}),
		))

	it("says how and by whom once answered, and who may answer when the reader can't", () =>
		run(
			Effect.gen(function* () {
				const answered = yield* Play.make(Approval, { ...props, state: { _tag: "Answered", choice: "approve", actor: { id: "ada", name: "Ada", kind: "person" }, at: "2026-12-07T10:00:00Z" } })
				yield* answered.expect(Locator.text("Approved · Ada · Dec 7, 2026, 10:00 AM")).toExist()
				yield* answered.expect(role("button", { name: "Approve" })).toBeAbsent()
				const other = yield* Play.make(Approval, { ...props, can: [], whoMayAnswer: "Only billing admins can approve this." })
				yield* other.expect(Locator.text("Only billing admins can approve this.")).toExist()
				yield* other.expect(role("button", { name: "Deny" })).toBeAbsent()
				const expired = yield* Play.make(Approval, { ...props, state: { _tag: "Expired" } })
				yield* expired.expect(Locator.text("Expired without an answer")).toExist()
			}),
		))
})
