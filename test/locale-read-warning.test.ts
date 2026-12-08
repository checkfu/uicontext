import { HtmlServer, Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { labels, LocaleProvider, localeSource } from "../src/Locale.ts"

const { t } = labels({ "demo.retry": "Try again" })

const piece = (name: string, reads: boolean) =>
	Html.component({ name, model: Schema.Struct({}), message: Schema.Never, ...(reads ? { reads: { locale: localeSource } } : {}) }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => h.p.children(t(h, "demo.retry")),
	})

const Silent = piece("CalendarPage", false)
const Reading = piece("FailurePage", true)

const page = Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => LocaleProvider(h, { props: { locale: "de-DE", labels: { "demo.retry": "Erneut versuchen" } }, view: () => h.main.children(Silent(h, {}), Silent(h, { key: "2" }), Reading(h, {})) }),
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

describe("a piece that doesn't read the locale", () => {
	it("stays English, and says once in development which component needs `reads: { locale }`", async () => {
		// the warning is for development in a browser: a phone's engine has no location to read
		vi.stubGlobal("location", new URL("http://localhost/"))
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
		const html = (await Effect.runPromise(HtmlServer.renderToHtml(page, {}))).html
		expect(html).toContain("<p>Try again</p>")
		expect(html).toContain("<p>Erneut versuchen</p>")
		const messages = warn.mock.calls.map((call) => String(call[0]))
		expect(messages.filter((m) => m.includes("CalendarPage"))).toHaveLength(1)
		expect(messages[0]).toContain("reads: { locale: localeSource }")
		expect(messages.some((m) => m.includes("FailurePage"))).toBe(false)
	})
})
