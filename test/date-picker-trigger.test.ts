import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { DatePicker, datePickerTrigger } from "../src/DatePicker.ts"
import { ssr } from "./kit-harness.ts"

// A date picked from the caller's own button: no field, and the button opens the calendar.

const Chip = Html.component({ name: "Chip", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		DatePicker(h, {
			props: { label: "Target", id: "target", look: "trigger", value: "2027-03-31", today: "2026-12-02", locale: "en-US" },
			slots: { trigger: h.button.attrs(datePickerTrigger("target")).children("Mar 31") },
		}),
})

describe("date picker from a trigger", () => {
	it("draws the caller's button, which opens the calendar, and no field", async () => {
		const html = await ssr(Chip, {})
		expect(html).toMatch(/<button[^>]*popovertarget="target-calendar"[^>]*>Mar 31<\/button>/u)
		expect(html).toContain('aria-haspopup="dialog"')
		expect(html).toContain('id="target-calendar"')
		expect(html).not.toContain('aria-label="Choose target"')
		expect(html).toContain(">Clear<")
	})
})
