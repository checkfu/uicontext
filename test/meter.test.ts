import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { CountBadge } from "../src/CountBadge.ts"
import { LocaleProvider, localeSource } from "../src/Locale.ts"
import { Meter, MeterBreakdown } from "../src/Meter.ts"
import { serverHtml, ssr, textOf } from "./kit-harness.ts"

// Numbers in the reader's language, and a breakdown whose parts share a name.

const Numbers = Html.component({ name: "Numbers", model: Schema.Struct({}), message: Schema.Never, reads: { locale: localeSource } }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => h.div.children(Meter(h, { label: "Disk", value: 41 }), CountBadge(h, { count: 1234, max: 9999, noun: "order" })),
})
const German = Html.component({ name: "German", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => LocaleProvider(h, { props: { locale: "de-DE" }, view: () => Numbers(h, {}) }),
})

describe("meter and count badge", () => {
	it("says its share and its count as the provider's language writes them", async () => {
		const html = await ssr(German, {})
		expect(html).toContain("41\u00a0%")
		expect(textOf(html)).toContain("1.234 1.234 orders")
	})

	it("draws parts that share a name, or are named as the bar's own rest and free", async () => {
		const parts = ["Other", "Other", "rest", "free"].map((label) => ({ label, value: 2 }))
		expect(textOf(await serverHtml((h) => MeterBreakdown(h, { label: "Storage", max: 10, parts })))).toContain("Other 2 Other 2 rest 2 free 2 Free 2")
	})
})
