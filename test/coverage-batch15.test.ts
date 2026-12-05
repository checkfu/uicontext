import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { FileBrowser, pathTo, sortItems } from "../src/FileBrowser.ts"
import { describeRecurrence, fromCron, nextRuns, RecurrenceEditor, toCron, weekdayMornings } from "../src/RecurrenceEditor.ts"
import { parseQuery, RequestBuilder, resolveVariables, toCurl, unknownVariables, withQuery } from "../src/RequestBuilder.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("request builder", () => {
	it("reads and rebuilds the query string", () => {
		expect(parseQuery("https://a.example/c?x=1&y=hello%20w&z#h")).toEqual([
			{ key: "x", value: "1", enabled: true },
			{ key: "y", value: "hello w", enabled: true },
			{ key: "z", value: "", enabled: true },
		])
		const rows = [{ key: "q", value: "a b", enabled: true }, { key: "t", value: "{{tok}}", enabled: true }, { key: "off", value: "1", enabled: false }]
		expect(withQuery("https://a.example/c?x=1#h", rows)).toBe("https://a.example/c?q=a%20b&t={{tok}}#h")
		expect(withQuery("https://a.example/c?x=1", [])).toBe("https://a.example/c")
	})

	it("fills variables and names the missing", () => {
		expect(resolveVariables("{{base}}/x/{{ id }}", { base: "https://h", id: "7" })).toBe("https://h/x/7")
		expect(unknownVariables("{{base}} {{token}} {{token}}", { base: "x" })).toEqual(["token"])
	})

	it("writes curl with quoting, leaving out switched-off headers", () => {
		const curl = toCurl({ method: "POST", url: "{{u}}/x", headers: [{ key: "A", value: "it's", enabled: true }, { key: "B", value: "1", enabled: false }], body: "{}" }, { u: "https://h" })
		expect(curl).toBe("curl -X POST 'https://h/x' \\\n  -H 'A: it'\\''s' \\\n  --data '{}'")
	})

	it("shows the request, its tabs and the response", async () => {
		const html = await ssr(page((h) => RequestBuilder(h, {
			props: {
				label: "Create",
				value: { method: "GET", url: "{{base}}/items?limit=20", headers: [], body: "" },
				variables: { base: "https://api.example.com" },
				response: { status: 404, statusText: "Not Found", timeMs: 88, headers: [["content-type", "application/json"]], body: `{"error":"none"}` },
				locale: "en-US",
			},
		})), {})
		expect(html).toContain("role=\"tablist\"")
		expect(textOf(html)).toContain("https://api.example.com/items?limit=20")
		expect(textOf(html)).toContain("404 Not Found")
		expect(html).toContain("aria-label=\"Value, limit\"")
		expect(textOf(html)).toContain("\"error\": \"none\"")
	})
})

describe("file browser", () => {
	const items = [
		{ id: "a", name: "A", kind: "folder" as const, parent: null },
		{ id: "b", name: "B", kind: "folder" as const, parent: "a" },
		{ id: "f2", name: "File 10", kind: "file" as const, parent: null, size: 2_400 },
		{ id: "f1", name: "File 2", kind: "file" as const, parent: null, size: 120 },
	]

	it("walks the path and sorts folders first, numbers as people count", () => {
		expect(pathTo(items, "b").map((i) => i.id)).toEqual(["a", "b"])
		expect(pathTo(items, null)).toEqual([])
		expect(sortItems(items.filter((i) => i.parent === null), "name", false).map((i) => i.name)).toEqual(["A", "File 2", "File 10"])
		expect(sortItems(items.filter((i) => i.parent === null), "size", true).map((i) => i.name)).toEqual(["A", "File 10", "File 2"])
	})

	it("lists the folder as a multi-select listbox", async () => {
		const html = await ssr(page((h) => FileBrowser(h, { props: { label: "Drive", items, locale: "en-US" } })), {})
		expect(html).toContain("aria-multiselectable=\"true\"")
		expect(html.match(/role="option"/g)?.length).toBe(3)
		expect(textOf(html)).toContain("3 items")
		expect(textOf(html)).toContain("2 KB")
	})

	it("opens inside a folder, with the path to it", async () => {
		const html = await ssr(page((h) => FileBrowser(h, { props: { label: "Drive", items, value: "b", readOnly: true } })), {})
		expect(html).toContain("aria-current=\"page\"")
		expect(textOf(html)).toContain("This folder is empty.")
		expect(textOf(html)).not.toContain("New folder")
	})
})

describe("recurrence editor", () => {
	const weekdays = weekdayMornings("2026-03-02")

	it("says the rule in a sentence", () => {
		expect(describeRecurrence(weekdays, "en-US")).toBe("Every weekday at 9:00 AM")
		expect(describeRecurrence({ ...weekdays, interval: 2, weekdays: [4, 1], times: ["17:30", "09:00"] }, "en-US")).toBe("Every 2 weeks on Monday and Thursday at 9:00 AM and 5:30 PM")
		expect(describeRecurrence({ ...weekdays, frequency: "monthly", monthBy: "weekday", nth: -1, nthWeekday: 5, ends: "after", count: 3 }, "en-US")).toBe("Every month on the last Friday at 9:00 AM, 3 times")
		expect(describeRecurrence({ ...weekdays, frequency: "monthly", monthDay: 22 }, "en-US")).toBe("Every month on the 22nd at 9:00 AM")
	})

	it("lists the next runs", () => {
		expect(nextRuns(weekdays, "2026-03-06T10:00", 2)).toEqual(["2026-03-09T09:00", "2026-03-10T09:00"])
		// every other week from the week of 2 March: 2, 5, 16, 19 March
		expect(nextRuns({ ...weekdays, interval: 2, weekdays: [1, 4] }, "2026-03-01T00:00", 4)).toEqual(["2026-03-02T09:00", "2026-03-05T09:00", "2026-03-16T09:00", "2026-03-19T09:00"])
		// the last Friday, three times only, counted from the start
		expect(nextRuns({ ...weekdays, frequency: "monthly", monthBy: "weekday", nth: -1, nthWeekday: 5, ends: "after", count: 3 }, "2026-04-01T00:00", 5)).toEqual(["2026-04-24T09:00", "2026-05-29T09:00"])
		expect(nextRuns({ ...weekdays, frequency: "hourly", interval: 6, times: ["00:15"] }, "2026-03-04T10:30", 3)).toEqual(["2026-03-04T12:15", "2026-03-04T18:15", "2026-03-05T00:15"])
		expect(nextRuns({ ...weekdays, ends: "on", until: "2026-03-03" }, "2026-03-03T10:00", 3)).toEqual([])
	})

	it("goes to cron and back where cron can say it", () => {
		expect(toCron(weekdays)).toBe("0 9 * * 1-5")
		expect(toCron({ ...weekdays, interval: 2 })).toBeNull()
		expect(toCron({ ...weekdays, frequency: "hourly", interval: 6, times: ["00:15"] })).toBe("15 */6 * * *")
		const read = fromCron("30 8,20 * * mon,wed-fri", weekdays)
		expect("rule" in read && read.rule).toMatchObject({ frequency: "weekly", weekdays: [1, 3, 4, 5], times: ["08:30", "20:30"] })
		expect("rule" in fromCron("0 9 1 * *", weekdays) && fromCron("0 9 1 * *", weekdays)).toMatchObject({ rule: { frequency: "monthly", monthDay: 1 } })
		expect("problem" in fromCron("0 9 * 1 *", weekdays)).toBe(true)
		expect("problem" in fromCron("x", weekdays)).toBe(true)
	})

	it("draws the form, the sentence and the runs", async () => {
		const html = await ssr(page((h) => RecurrenceEditor(h, { props: { label: "Standup", value: weekdays, from: "2026-03-04T08:00", timeZone: "Europe/Berlin", locale: "en-US" } })), {})
		expect(textOf(html)).toContain("Every weekday at 9:00 AM")
		expect(html.match(/aria-pressed="true"/g)?.length).toBe(5)
		expect(html).toContain("value=\"0 9 * * 1-5\"")
		expect(html.match(/<time /g)?.length).toBe(5)
	})
})
