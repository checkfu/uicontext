import { readdirSync, readFileSync } from "node:fs"
import { HtmlServer, Html } from "effect/ui/html"
import { DirectionProvider } from "effect/ui/kit"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { countLabel, directionOf, labels, LocaleProvider, localeSource } from "../src/Locale.ts"
import { de } from "../src/locale/de.ts"
import { fr } from "../src/locale/fr.ts"
import { es } from "../src/locale/es.ts"
import { ja } from "../src/locale/ja.ts"
import { ar } from "../src/locale/ar.ts"
import { PivotTable } from "../src/PivotTable.ts"
import { RunHistory } from "../src/Runs.ts"
import { DatePicker } from "../src/DatePicker.ts"
import { en } from "../src/locale/en.ts"

const Reader = Html.component({
	name: "Reader",
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { locale: localeSource, direction: { provider: DirectionProvider, optional: true } },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => h.p.children(`${h.reads.locale?.locale ?? "none"} ${h.reads.locale?.labels["x"] ?? "-"} ${h.reads.direction?.direction ?? "none"}`),
})

const page = (props: Parameters<typeof LocaleProvider>[1]["props"] | null) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => (props === null ? Reader(h, {}) : LocaleProvider(h, { props, view: (l) => h.main.attrs({ lang: l.locale, dir: l.direction }).children(Reader(h, {})) })),
	})

const pivot = (provider: Parameters<typeof LocaleProvider>[1]["props"], own?: string) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => LocaleProvider(h, { props: provider, view: () => PivotTable(h, { props: {
			label: "Revenue", rows: "region", value: "amount", fixed: true, ...(own === undefined ? {} : { locale: own }),
			fields: [{ key: "region", label: "Region" }, { key: "amount", label: "Amount", measure: true, format: "currency" }],
			records: [{ region: "North", amount: 1234567 }],
		} }) }),
	})

const render = async (props: Parameters<typeof page>[0]) => (await Effect.runPromise(HtmlServer.renderToHtml(page(props), {}))).html

describe("locale", () => {
	it("shares the language, labels and direction with the pieces inside", async () => {
		const html = await render({ locale: "ar-EG", labels: { x: "س" } })
		expect(html).toContain('<main lang="ar-EG" dir="rtl">')
		expect(html).toContain("ar-EG س rtl")
	})

	it("leaves a piece English and left to right without a provider", async () => {
		expect(await render(null)).toContain("none - none")
	})

	it("formats with the provider's language and currency, unless the piece sets its own", async () => {
		const html = async (page: ReturnType<typeof pivot>) => (await Effect.runPromise(HtmlServer.renderToHtml(page, {}))).html
		expect(await html(pivot({ locale: "de-DE", currency: "EUR" }))).toContain("1.234.567\u00a0€")
		expect(await html(pivot({ locale: "de-DE", currency: "EUR" }, "en-US"))).toContain("€1,234,567")
	})

	it("dates in a run list and a date field follow the provider", async () => {
		const page = Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({
			init: () => ({}),
			update: ($) => $.model,
			view: (h) => LocaleProvider(h, { props: { locale: "fr-FR", timeZone: "Europe/Paris" }, view: () => h.main.children(
				RunHistory(h, { props: { label: "Runs", status: "ready", timeZone: "Europe/Paris", runs: [
					{ id: "r1", title: "Order lookup", status: "succeeded", startedAt: "2026-12-05T16:00:00Z", durationMs: 4000, can: [] },
				] }, onEmit: () => undefined }),
				DatePicker(h, { props: { label: "Due", value: "2026-12-05", today: "2026-12-01" }, onEmit: () => undefined }),
			) }),
		})
		const html = (await Effect.runPromise(HtmlServer.renderToHtml(page, {}))).html
		expect(html).toContain("sam. 5 déc.")
		expect(html).not.toContain("Sat, Dec 5")
	})

	it("counts in the reader's language and plural form", () => {
		const reading = (locale: string, labels: Readonly<Record<string, string>>) => ({ reads: { locale: { locale, direction: "ltr" as const, labels } } })
		expect(countLabel({}, 1, "item")).toBe("1 item")
		expect(countLabel({}, 5, "item")).toBe("5 items")
		expect(countLabel(reading("de-DE", de), 5, "item")).toBe("5 Einträge")
		expect(countLabel(reading("de-DE", de), 1234, "item")).toBe("1.234 Einträge")
		// Polish has a "few" form; a translation that gives it gets it
		const pl = { "count.item.one": "{n} element", "count.item.few": "{n} elementy", "count.item.other": "{n} elementów" }
		expect([1, 3, 5].map((n) => countLabel(reading("pl", pl), n, "item"))).toEqual(["1 element", "3 elementy", "5 elementów"])
	})

	it("reads a language's direction", () => {
		expect(directionOf("he")).toBe("rtl")
		expect(directionOf("de-DE")).toBe("ltr")
	})

	// the whole English table is for translations; a piece that imported it would ship every piece's words
	it("leaves the whole English table to translations", () => {
		const src = new URL("../src/", import.meta.url)
		const importers = readdirSync(src, { recursive: true, encoding: "utf8" })
			.filter((file) => file.endsWith(".ts") && !/^locale\/[a-z]{2}\.ts$/u.test(file))
			.filter((file) => /from "[^"]*locale\/en\.ts"|from "\.\/en\.ts"/u.test(readFileSync(new URL(file, src), "utf8")))
		expect(importers).toEqual([])
	})

	it("fills a label's placeholders, from the provider's text or the English", () => {
		const { t } = labels(en)
		const keys = Object.keys(en) as Array<keyof typeof en>
		if (keys.length === 0) return
		const key = keys[0]!
		const reads = { reads: { locale: { locale: "de", direction: "ltr" as const, labels: { [key]: "übersetzt {x}" } } } }
		expect(t(reads, key as never)).toMatch(/^übersetzt/u)
		expect(t({}, key as never)).toBe(en[key].replaceAll(/\{\w+\}/gu, (m) => m))
	})

	// a language may add plural forms English lacks (Arabic's zero, two, few and many), and its "one"
	// may name the one without the number ("بطاقة واحدة")
	it.each([["German", de], ["French", fr], ["Spanish", es], ["Japanese", ja], ["Arabic", ar]] as const)("gives the %s every English key, with the same placeholders", (_, labels) => {
		const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/gu)].map((m) => m[1]).sort()
		const own = labels as Record<string, string>
		const extra = Object.keys(own).filter((key) => !(key in en))
		expect(extra.filter((key) => !/^count\.\w+\.(zero|two|few|many)$/u.test(key) || !(`${key.replace(/\.\w+$/u, "")}.other` in en))).toEqual([])
		expect(Object.keys(en).filter((key) => !(key in own))).toEqual([])
		for (const [key, text] of Object.entries(en)) {
			const theirs = holes(own[key] ?? "")
			if (/^count\.\w+\.one$/u.test(key) && theirs.length === 0) continue
			expect(theirs, key).toEqual(holes(text))
		}
		for (const key of extra) expect(holes(own[key]!).filter((hole) => hole !== "n"), key).toEqual([])
	})

	it("reads Arabic right to left from the language alone", () => {
		expect(directionOf("ar-EG")).toBe("rtl")
		expect(directionOf("ja-JP")).toBe("ltr")
	})
})
