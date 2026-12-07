import { describe, it } from "vitest"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { EnterNew } from "../src/Motion.ts"
import { LineItems, LineItemsEvents } from "../src/LineItems.ts"
import { PhoneInput, PhoneInputEvents } from "../src/PhoneInput.ts"
import { RequestBuilder, RequestBuilderEvents } from "../src/RequestBuilder.ts"

// The app owns each piece's value; the piece keeps only text mid-edit. A piece asks for a change;
// when the app keeps the old value (a scene never changes props), the piece shows the old value.

describe("phone input", () => {
	const field = HtmlLocator.label("Mobile")

	it("shows the app's number when the app keeps it", () => {
		const s = HtmlScene.start(PhoneInput, { label: "Mobile", value: "+447700900123", country: "GB" })
		s.type(field, "7700 900124")
			.emitted(PhoneInputEvents.RequestedChange({ value: "+447700900124", country: "GB", valid: true }))
			.expect(field).toHaveValue("7700 900123")
	})

	it("keeps the text as typed while it reads as the app's number", () => {
		const s = HtmlScene.start(PhoneInput, { label: "Mobile", value: "+447700900123", country: "GB" })
		s.type(field, "07700900123")
			.emitted(PhoneInputEvents.RequestedChange({ value: "+447700900123", country: "GB", valid: true }))
			.expect(field).toHaveValue("07700900123")
			.blur(field)
			.expect(field).toHaveValue("7700 900123")
	})
})

describe("line items", () => {
	const value = [{ description: "Hours", quantity: 3, unitPrice: 120 }]
	const props = { label: "Bill", currency: "USD", locale: "en-US", value }

	it("shows the app's line when the app keeps it", () => {
		const s = HtmlScene.start(LineItems, props).expectMount(EnterNew({ key: "" }))
		const qty = HtmlLocator.label("Quantity, line 1, Hours")
		s.type(qty, "4")
			.emitted(LineItemsEvents.RequestedChange({ value: [{ ...value[0]!, quantity: 4 }], total: 480 }))
			.expect(qty).toHaveValue("3")
	})

	it("keeps a description's trailing space while it's typed", () => {
		const s = HtmlScene.start(LineItems, props).expectMount(EnterNew({ key: "" }))
		const description = HtmlLocator.label("Description, line 1")
		s.type(description, "Hours ")
			.emitted(LineItemsEvents.RequestedChange({ value, total: 360 }))
			.expect(description).toHaveValue("Hours ")
	})
})

describe("request builder", () => {
	const value = { method: "GET" as const, url: "https://a.example/c?x=1", headers: [], body: "" }

	it("shows the app's URL when the app keeps it", () => {
		const s = HtmlScene.start(RequestBuilder, { label: "Try it", value })
		const url = HtmlLocator.label("URL")
		s.type(url, "https://a.example/d")
			.emitted(RequestBuilderEvents.RequestedChange({ value: { ...value, url: "https://a.example/d" } }))
			.expect(url).toHaveValue("https://a.example/c?x=1")
			.expect(HtmlLocator.label("Value, x")).toHaveValue("1")
	})
})
