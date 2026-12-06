import { describe, it } from "vitest"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { AddressInput, AddressInputEvents } from "../src/AddressInput.ts"
import { Timesheet, TimesheetEvents } from "../src/Timesheet.ts"
import { VariantEditor, VariantEditorEvents } from "../src/VariantEditor.ts"

// The app owns each piece's value; the piece keeps only text mid-edit. A piece asks for a change;
// when the app keeps the old value (a scene never changes props), the piece shows the old value.

describe("address input", () => {
	const value = { country: "US", line1: "1 Ferry Building", line2: "", city: "San Francisco", region: "CA", postal: "94111" }

	it("shows the app's address when the app keeps it", () => {
		const s = HtmlScene.start(AddressInput, { label: "Shipping", value, locale: "en-US" })
		const city = HtmlLocator.label("City")
		s.type(city, "Oakland")
			.emitted(AddressInputEvents.RequestedChange({ value: { ...value, city: "Oakland" }, complete: true }))
			.expect(city).toHaveValue("San Francisco")
	})
})

describe("timesheet", () => {
	const props = { label: "Week", days: ["2026-03-02", "2026-03-03"], projects: [{ id: "web", name: "Website" }], value: [{ id: "w", project: "web", hours: [7.5, 1] }], locale: "en-GB" }
	const monday = HtmlLocator.label("Website, Monday 2 March")

	it("shows the app's hours when the app keeps them", () => {
		const s = HtmlScene.start(Timesheet, props)
		s.type(monday, "8")
			.emitted(TimesheetEvents.RequestedChange({ value: [{ id: "w", project: "web", hours: [8, 1] }] }))
			.expect(monday).toHaveValue("7:30")
	})

	it("keeps text as typed while it reads as the app's hours, and unreadable text marked", () => {
		const s = HtmlScene.start(Timesheet, props)
		s.type(monday, "7.5")
			.emitted(TimesheetEvents.RequestedChange({ value: props.value }))
			.expect(monday).toHaveValue("7.5")
			.type(monday, "7.5x")
			.expect(monday).toHaveValue("7.5x")
			.expect(monday).toHaveAttribute("aria-invalid", "true")
	})
})

describe("variant editor", () => {
	const value = { options: [{ name: "Size", values: ["S"] }], variants: [{ values: ["S"], price: 10, sku: "TEE-S", stock: 3, offered: true }] }

	it("shows the app's SKU and price when the app keeps them", () => {
		const s = HtmlScene.start(VariantEditor, { label: "Variants", value, locale: "en-US" })
		const sku = HtmlLocator.label("SKU, S")
		const price = HtmlLocator.label("Price, S")
		s.type(sku, "TEE-X")
			.emitted(VariantEditorEvents.RequestedChange({ value: { ...value, variants: [{ ...value.variants[0]!, sku: "TEE-X" }] } }))
			.expect(sku).toHaveValue("TEE-S")
			.type(price, "12")
			.expect(price).toHaveValue("12")
			.blur(price)
			.emitted(VariantEditorEvents.RequestedChange({ value: { ...value, variants: [{ ...value.variants[0]!, price: 12 }] } }))
			.expect(price).toHaveValue("10")
	})
})
