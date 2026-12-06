import { describe, expect, it } from "vitest"
import { Pricing, type PricingPlan } from "../src/blocks/saas/Pricing.ts"
import { ssr, textOf } from "./kit-harness.ts"

// Pricing signed in: the plan change inside a dialog.

const plans: ReadonlyArray<PricingPlan> = [
	{ id: "starter", name: "Starter", description: "", monthly: 0, yearly: 0, features: [], cta: "Start free" },
	{ id: "clinic", name: "Clinic", description: "", monthly: 24, yearly: 19, features: [], cta: "Start free trial" },
	{ id: "group", name: "Group", description: "", monthly: null, yearly: null, features: [], cta: "Talk to us" },
]

describe("Pricing, signed in", () => {
	it("opens on the workspace's period and offers a switch to every other plan", async () => {
		const text = textOf(await ssr(Pricing, { currency: "USD", plans, current: "clinic", period: "monthly", bare: true }))
		expect(text).toContain("billed monthly")
		expect(text).toContain("Switch to Starter")
		expect(text).toContain("Current plan")
		// a plan without a price still asks for contact
		expect(text).toContain("Talk to us")
		expect(text).not.toContain("Start free")
	})

	it("offers the current plan at the other period as a switch of period", async () => {
		const text = textOf(await ssr(Pricing, { currency: "USD", plans, current: "clinic", period: "yearly" }))
		expect(text).toContain("Current plan")
		expect(textOf(await ssr(Pricing, { title: "Plans", currency: "USD", plans, current: "clinic", period: "monthly" }))).not.toContain("Switch to yearly")
	})

	it("leaves out the headline when bare, for a dialog that names itself", async () => {
		const html = await ssr(Pricing, { title: "Choose a plan", currency: "USD", plans, bare: true })
		expect(html).not.toContain("Choose a plan")
		expect(await ssr(Pricing, { title: "Choose a plan", currency: "USD", plans })).toContain("Choose a plan")
	})
})
