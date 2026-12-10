import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { TodayPage } from "../../src/templates/bot-console/pages/today/TodayPage.ts"
import { ssr } from "../kit-harness.ts"

// A template's empty section says so the kit's way: a title, then what will show up.

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })
const lines = (html: string) => [...html.matchAll(/<p[^>]*>([^<]+)<\/p>/g)].map((m) => m[1])

describe("template empty states", () => {
	it("titles each quiet section of Today, with a hint under it", async () => {
		const html = await ssr(page((h) => TodayPage(h, { bots: [], reports: [], routines: [], waiting: [], now: "2026-03-12T09:00:00Z", sidebarId: "sidebar" })), {})
		expect(lines(html)).toEqual(expect.arrayContaining([
			"Nothing needs your OK", "Bots ask here before they act.",
			"Every report read", "New reports show here.",
			"Nothing runs in the next day", "Routines show here before they run.",
		]))
	})
})
