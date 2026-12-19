import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { commands } from "vitest/browser"
import { afterEach, describe, expect, it } from "vitest"
import { Approval } from "../../src/Approval.ts"
import { find, mount, spokenName, until } from "./harness.ts"

// A listed approval card's keycap keeps its room until the card has focus. Only a real browser lays
// a button out, so only here can it show that focus moving into the card leaves its buttons where
// they were, and a press lands where it began.

const Message = UiSchema.TaggedEnum({ Picked: { choice: Schema.String } })

// whatever is picked, the card stays asked: one press only moves focus
const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ picked: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ picked: null }),
	update: { Picked: ($, { choice }) => $.evolve({ picked: choice }) },
	view: (h, model) =>
		h.div.children(
			Approval(h, {
				key: "approval",
				props: {
					id: "refund-4471",
					title: "Refund order #4471",
					digest: "refund:4471",
					actor: { id: "scout", name: "Scout", kind: "agent" },
					fields: [{ label: "Amount", value: "$129.00" }],
					choices: [
						{ id: "deny", label: "Deny", dismiss: true },
						{ id: "approve", label: "Refund", primary: true },
					],
					can: ["answer"],
					state: { _tag: "Pending" },
					listed: true,
				},
				onEmit: { RequestedPick: ({ choice }) => Message.Picked({ choice }) },
			}),
			h.output.children(model.picked ?? ""),
		),
})

const CARD = "section[aria-label='Approval: Refund order #4471']"

let dispose = async () => {}
afterEach(() => dispose())

/** The mounted card, its two buttons and the main button's keycap, once the card's styles are in. */
const mountedCard = async () => {
	const mounted = mount(Host, {}, { width: 600, height: 400 })
	dispose = mounted.dispose
	const card = await find<HTMLElement>(mounted.root, CARD)
	await until(() => getComputedStyle(card).display === "flex", "the card's StyleX rules have loaded")
	const buttons = [...card.querySelectorAll<HTMLButtonElement>("button")]
	const [deny, refund] = buttons
	// Deny first, the main one last; its keycap is the span that hides it from a screen reader
	expect(buttons.map(spokenName)).toEqual(["Deny", "Refund"])
	if (deny === undefined || refund === undefined) throw new Error("the card offers no Deny and Refund")
	const cap = refund.querySelector<HTMLElement>("span[aria-hidden='true']")
	if (cap === null) throw new Error("the main button carries no keycap")
	return { mounted, card, deny, refund, cap }
}

describe("a listed approval card's keycap", () => {
	it("is hidden, not gone, until the card has focus, so its buttons hold still", async () => {
		const { card, deny, refund, cap } = await mountedCard()
		expect(getComputedStyle(cap).visibility).toBe("hidden")
		// laid out all the while (a flex item of its button), only unseen
		expect(getComputedStyle(cap).display).not.toBe("none")
		const refundBefore = refund.getBoundingClientRect()
		const denyBefore = deny.getBoundingClientRect()
		const capBefore = cap.getBoundingClientRect()
		// a real press on the card's title gives it focus, as a click anywhere on it does
		await commands.pointTo(`${CARD} h3`, 2, 0, 0, true)
		await until(() => document.activeElement === card, "the card takes focus")
		expect(getComputedStyle(cap).visibility).toBe("visible")
		// the keycap, the main button and the one beside it are where they were, to well under a pixel
		const held = [cap, refund, deny].map((el) => el.getBoundingClientRect())
		expect(held.flatMap((r) => [r.x, r.y, r.width, r.height])).toEqual(
			[capBefore, refundBefore, denyBefore].flatMap((r) => [r.x, r.y, r.width, r.height]).map((n) => expect.closeTo(n, 1)),
		)
	})

	it("lets a press on Deny land on Deny although the card takes focus as the button goes down", async () => {
		const { mounted, card, deny, refund, cap } = await mountedCard()
		expect(getComputedStyle(cap).visibility).toBe("hidden")
		const edge = deny.getBoundingClientRect().width / 2 - 3
		await commands.pointTo(`${CARD} button:nth-of-type(1)`, 2, edge, 0, true)
		await until(() => mounted.root.querySelector("output")?.textContent === "deny", "the press that began on Deny answers Deny")
		// the keycap showed under the press, from the card's new focus
		expect(card.contains(document.activeElement)).toBe(true)
		expect(getComputedStyle(cap).visibility).toBe("visible")
		expect(refund.getAttribute("aria-keyshortcuts")).toBe("Meta+Enter")
		expect(deny.getAttribute("aria-keyshortcuts")).toBeNull()
	})
})
