import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { allows, consentFor, CookieConsent } from "../src/CookieConsent.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

const categories = [
	{ id: "necessary", label: "Necessary", required: true },
	{ id: "analytics", label: "Analytics", description: "Count visits." },
]

describe("cookie consent", () => {
	it("keeps needed kinds on whatever the choice", () => {
		expect(consentFor(categories, false)).toEqual({ necessary: true, analytics: false })
		expect(consentFor(categories, true)).toEqual({ necessary: true, analytics: true })
		expect(allows(categories, null, "necessary")).toBe(true)
		expect(allows(categories, null, "analytics")).toBe(false)
		expect(allows(categories, { analytics: true }, "analytics")).toBe(true)
	})

	it("asks until a choice is stored, with Reject all before Accept all", async () => {
		const text = textOf(await ssr(page((h) => CookieConsent(h, { props: { categories, value: null, policyHref: "/cookies" } })), {}))
		expect(text).toContain("We use cookies")
		expect(text.indexOf("Reject all")).toBeLessThan(text.indexOf("Accept all"))
		expect(text).toContain("Cookie policy")
	})

	it("hides once stored, and shows the choices when reopened", async () => {
		const stored = await ssr(page((h) => CookieConsent(h, { props: { categories, value: { necessary: true, analytics: false } } })), {})
		expect(textOf(stored)).not.toContain("Accept all")
		const reopened = textOf(await ssr(page((h) => CookieConsent(h, { props: { categories, value: { necessary: true, analytics: false }, open: true } })), {}))
		expect(reopened).toContain("Your cookie choices")
		expect(reopened).toContain("Always on")
		expect(reopened).toContain("Save choices")
		expect(reopened).toContain("Cancel")
	})

	it("shows the choices in a settings page, with no Cancel", async () => {
		const html = await ssr(page((h) => CookieConsent(h, { props: { categories, value: null, inline: true } })), {})
		expect(textOf(html)).toContain("Save choices")
		expect(textOf(html)).not.toContain("Cancel")
		expect(html).toContain("role=\"switch\"")
	})
})
