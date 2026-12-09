import { describe, expect, it, vi } from "vitest"
import { compareValues } from "../src/domain/RecordQuery.ts"
import {
	decodeView,
	defaultView,
	encodeView,
	fieldKinds,
	type Item,
	type Property,
	sameView,
	viewOf,
	visibleFields,
} from "../src/domain/Record.ts"
import { filterItems, newCondition, operatorsFor } from "../src/Filter.ts"
import {
	choicesOf,
	choiceValue,
	editorOf,
	fieldLocked,
	fileName,
	formatValue,
	invalidValue,
	kindGlyph,
	kindLabel,
	kindWidth,
	parseInput,
	sortItems,
} from "../src/Property.ts"
import { collectionIntent, refusalToast, shortcutTargets, usableShortcuts } from "../src/RecordKeys.ts"

// The record domain: every field kind formats, validates, parses, sorts and filters; views
// round-trip through text; the shared keymap means the same thing in every layout.

const f = (key: string, kind: Property["kind"], extra: Partial<Property> = {}): Property => ({ key, label: key, kind, ...extra })

const email = f("email", "email")
const phone = f("phone", "phone")
const rating = f("rating", "rating", { max: 5 })
const files = f("files", "attachment")
const company = f("company", "relation", {
	relation: { target: "Companies", multiple: false },
	options: [
		{ value: "c1", label: "Acme" },
		{ value: "c2", label: "Globex" },
		{ value: "c3", label: "Initech" },
	],
})
const tags = f("tags", "relation", { relation: { target: "Tags" }, options: [{ value: "a", label: "Alpha" }, { value: "b", label: "Beta" }] })
const total = f("total", "rollup", { result: "number", rollup: { relation: "company", field: "arr", aggregate: "sum" }, format: { style: "currency", currency: "USD", decimals: 0 } })
const score = f("score", "formula", { formula: "prop(\"rating\") * 20", result: "number" })
const broken = f("broken", "formula", { formula: "prop(\"Estimat\")", error: "Unknown field Estimat" })
const arr = f("arr", "number", { format: { style: "currency", currency: "USD", decimals: 0 } })
const share = f("share", "number", { format: { style: "percent" } })

const record = (id: string, values: Item["values"]): Item => ({ id, title: id, values })

describe("field kinds", () => {
	it("has every kind with a glyph, a name and a width", () => {
		expect(fieldKinds).toHaveLength(15)
		for (const kind of fieldKinds) {
			expect(kindGlyph[kind]).not.toBe("")
			expect(kindLabel[kind]).not.toBe("")
			expect(kindWidth[kind]).toBeGreaterThan(0)
		}
	})

	it("formats each kind as text", () => {
		expect(formatValue(email, "ada@example.com")).toBe("ada@example.com")
		expect(formatValue(rating, 4)).toBe("4 of 5")
		expect(formatValue(files, ["https://cdn.example.com/a/Brief%20v2.pdf", "https://x.io/logo.png?v=2"])).toBe(
			"Brief v2.pdf, logo.png",
		)
		expect(formatValue(company, ["c2"])).toBe("Globex")
		expect(formatValue(tags, ["a", "b"])).toBe("Alpha, Beta")
		expect(formatValue(arr, 12000, "en-US")).toBe("$12,000")
		expect(formatValue(share, 0.125, "en-US")).toBe("12.5%")
		expect(formatValue(total, 3400, "en-US")).toBe("$3,400")
		expect(formatValue(broken, null)).toBe("Error: Unknown field Estimat")
	})

	it("checks values against each kind", () => {
		expect(invalidValue(email, "ada@example.com")).toBeUndefined()
		expect(invalidValue(email, "ada")).toMatch(/email/u)
		expect(invalidValue(phone, "+1 (415) 555-0100")).toBeUndefined()
		expect(invalidValue(phone, "call me")).toMatch(/phone/u)
		expect(invalidValue(rating, 3)).toBeUndefined()
		expect(invalidValue(rating, 6)).toMatch(/0 to 5/u)
		expect(invalidValue(rating, 2.5)).toBeDefined()
		expect(invalidValue(files, ["https://x.io/a.pdf"])).toBeUndefined()
		expect(invalidValue(files, "a.pdf")).toBeDefined()
		expect(invalidValue(company, ["c1"])).toBeUndefined()
		expect(invalidValue(company, ["c1", "c2"])).toMatch(/one record/u)
		expect(invalidValue(company, ["nope"])).toBeDefined()
		expect(invalidValue(tags, ["a", "b"])).toBeUndefined()
		expect(invalidValue(score, 3)).toMatch(/computed/u)
		expect(invalidValue(total, null)).toMatch(/computed/u)
	})

	it("reads typed text back into values", () => {
		expect(parseInput(rating, " 4 ")).toBe(4)
		expect(parseInput(arr, "12,000")).toBe(12000)
		expect(parseInput(share, "40%")).toBe(0.4)
		expect(parseInput(files, "https://a.io/x.pdf, https://a.io/y.png")).toEqual(["https://a.io/x.pdf", "https://a.io/y.png"])
		expect(parseInput(files, "")).toEqual([])
		expect(parseInput(email, " ada@example.com ")).toBe("ada@example.com")
	})

	it("says how each kind is edited, and locks computed ones", () => {
		expect(editorOf(rating)).toBe("menu")
		expect(editorOf(company)).toBe("menu")
		expect(editorOf(email)).toBe("input")
		expect(editorOf(score)).toBe("none")
		expect(fieldLocked(score)).toMatch(/formula/u)
		expect(fieldLocked(total)).toMatch(/rollup/u)
		expect(fieldLocked(email)).toBeUndefined()
		expect(choicesOf(rating).map((c) => c.value)).toEqual(["0", "1", "2", "3", "4", "5"])
		expect(choiceValue(rating, "3")).toBe(3)
		expect(choicesOf(company)).toHaveLength(3)
	})

	it("names a file from its URL", () => {
		expect(fileName("https://cdn.example.com/files/Q3%20plan.key#page=2")).toBe("Q3 plan.key")
		expect(fileName("report.pdf")).toBe("report.pdf")
	})

	it("sorts each kind the way a person expects, empty last both ways", () => {
		const rows = [
			record("a", { rating: 2, company: ["c3"], files: ["x", "y"], score: 40 }),
			record("b", { rating: null, company: [], files: [], score: null }),
			record("c", { rating: 5, company: ["c1"], files: ["x"], score: 100 }),
		]
		const fields = [rating, company, files, score]
		const ids = (key: string, direction: "asc" | "desc") =>
			sortItems(rows, fields, { key, direction }, "en").map((r) => r.id)
		expect(ids("rating", "desc")).toEqual(["c", "a", "b"])
		expect(ids("rating", "asc")).toEqual(["a", "c", "b"])
		expect(ids("company", "asc")).toEqual(["c", "a", "b"])
		expect(ids("files", "desc")).toEqual(["a", "c", "b"])
		expect(ids("score", "desc")).toEqual(["c", "a", "b"])
	})

	it("sorts by several keys in order", () => {
		const rows = [record("a", { r: 1, n: "b" }), record("b", { r: 2, n: "a" }), record("c", { r: 1, n: "a" })]
		const fields = [f("r", "rating"), f("n", "text")]
		expect(
			sortItems(rows, fields, [
				{ key: "r", direction: "asc" },
				{ key: "n", direction: "asc" },
			], "en").map((r) => r.id),
		).toEqual(["c", "a", "b"])
	})

	it("reads each record's values once, not again for every comparison", () => {
		// 10,000 issues by priority: comparing read four values each time, half a million reads on a phone
		const priority: Property = { key: "priority", label: "Priority", kind: "select", options: ["urgent", "high", "medium", "low", "none"].map((value) => ({ value, label: value })) }
		let reads = 0
		const rows = Array.from({ length: 10_000 }, (_, i): Item => {
			const values = { priority: priority.options![(i * 7) % 5]!.value }
			return Object.defineProperty({ id: `i${i}`, title: `Issue ${i}` }, "values", { get: () => (reads++, values), enumerable: true }) as Item
		})
		const sorted = sortItems(rows, [priority], { key: "priority", direction: "asc" }, "en")
		expect(sorted.map((r) => r.values["priority"]).filter((v, i, all) => v !== all[i - 1])).toEqual(["urgent", "high", "medium", "low", "none"])
		// once each to sort, once each to check the order above
		expect(reads).toBe(20_000)
	})

	it("sorts by choices and numbers with no comparisons in script", () => {
		// 10,000 issues by priority called a comparator 140,000 times: 130-300 ms on an Android phone
		const priority = f("priority", "select", { options: ["urgent", "high", "medium", "low"].map((value) => ({ value, label: value })) })
		const estimate = f("estimate", "number")
		const rows = Array.from({ length: 10_000 }, (_, i): Item => ({ id: `i${i}`, title: `Issue ${i}`, values: { priority: priority.options![(i * 7) % 4]!.value, estimate: (i * 13) % 8 } }))
		const sort = vi.spyOn(Array.prototype, "sort")
		try {
			const sorted = sortItems(rows, [priority, estimate], [{ key: "priority", direction: "asc" }, { key: "estimate", direction: "desc" }], "en")
			expect(sort).not.toHaveBeenCalled()
			expect(sorted.slice(0, 3).map((r) => [r.values["priority"], r.values["estimate"]])).toEqual([["urgent", 4], ["urgent", 4], ["urgent", 4]])
		} finally {
			sort.mockRestore()
		}
	})

	it("orders choices, numbers, dates and checkboxes as comparing them does: empty last, ties in the order given", () => {
		const priority = f("priority", "select", { options: ["urgent", "high", "low"].map((value) => ({ value, label: value })) })
		const tags = f("tags", "multiSelect", { options: ["a", "b", "c"].map((value) => ({ value, label: value })) })
		const fields = [priority, tags, f("points", "number"), f("due", "date"), f("done", "checkbox"), rating]
		const pick = <A>(i: number, all: ReadonlyArray<A>) => all[(i * 2_654_435_761) % 4_294_967_296 % all.length]!
		const rows = Array.from({ length: 400 }, (_, i): Item => ({
			id: `r${i}`,
			title: `Row ${i}`,
			values: {
				priority: pick(i, ["urgent", "high", "low", "gone", null]),
				tags: pick(i + 1, [["c"], ["a", "b"], [], null]),
				points: pick(i + 2, [3, -1.5, 0, 12, null, 3]),
				due: pick(i + 3, ["2026-01-02", "2025-12-31", "2026-01-02T08:00:00.000Z", null]),
				done: pick(i + 4, [true, false, null]),
				rating: pick(i + 5, [5, 1, null]),
			},
		}))
		const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" })
		// what sorting by comparison gives, the way it always has
		const compared = (sorts: ReadonlyArray<{ key: string; direction: "asc" | "desc" }>) =>
			rows.map((r, i) => ({ r, i })).sort((x, y) => {
				for (const s of sorts) {
					const p = fields.find((q) => q.key === s.key)!
					const d = compareValues(p, x.r.values[s.key], y.r.values[s.key], collator)
					if (d !== 0) return x.r.values[s.key] == null || y.r.values[s.key] == null || (Array.isArray(x.r.values[s.key]) && (x.r.values[s.key] as Array<string>).length === 0) || (Array.isArray(y.r.values[s.key]) && (y.r.values[s.key] as Array<string>).length === 0) ? d : (s.direction === "asc" ? d : -d)
				}
				return x.i - y.i
			}).map((x) => x.r.id)
		for (const sorts of [
			[{ key: "priority", direction: "asc" as const }],
			[{ key: "priority", direction: "desc" as const }, { key: "points", direction: "asc" as const }],
			[{ key: "tags", direction: "asc" as const }, { key: "due", direction: "desc" as const }],
			[{ key: "done", direction: "desc" as const }, { key: "rating", direction: "asc" as const }, { key: "points", direction: "desc" as const }],
		]) expect(sortItems(rows, fields, sorts, "en").map((r) => r.id)).toEqual(compared(sorts))
	})
})

describe("filters on the new kinds", () => {
	const rows = [
		record("a", { email: "ada@acme.com", rating: 4, files: ["https://x.io/Brief.pdf"], company: ["c1"], score: 80 }),
		record("b", { email: "bo@globex.com", rating: 2, files: [], company: ["c2"], score: 40 }),
	]
	const fields = [email, rating, files, company, score]
	const ids = (conditions: Parameters<typeof filterItems>[1]["conditions"]) =>
		filterItems(rows, { match: "all", conditions }, fields).map((r) => r.id)

	it("offers operators by kind, computed fields by their result", () => {
		expect(operatorsFor(email)[0]).toBe("contains")
		expect(operatorsFor(rating)[0]).toBe("gte")
		expect(operatorsFor(company)).toContain("hasAny")
		expect(operatorsFor(files)[0]).toBe("isNotEmpty")
		expect(operatorsFor(score)).toContain("gt")
		expect(newCondition(company).value).toEqual([])
	})

	it("matches each kind", () => {
		expect(ids([{ key: "email", op: "contains", value: "globex" }])).toEqual(["b"])
		expect(ids([{ key: "rating", op: "gte", value: 3 }])).toEqual(["a"])
		expect(ids([{ key: "files", op: "isNotEmpty", value: null }])).toEqual(["a"])
		expect(ids([{ key: "files", op: "contains", value: "brief" }])).toEqual(["a"])
		expect(ids([{ key: "company", op: "hasAny", value: ["c2"] }])).toEqual(["b"])
		expect(ids([{ key: "score", op: "lt", value: 50 }])).toEqual(["b"])
	})
})

describe("views", () => {
	const view = defaultView("board", {
		groupBy: "status",
		sort: [{ key: "priority", direction: "asc" }],
		hidden: ["due"],
		filter: { match: "any", conditions: [{ key: "status", op: "is", value: ["todo"] }] },
		widths: { title: 320 },
		form: { title: "Report a bug", fields: [{ key: "title", required: true }, { key: "email", help: "We reply here" }] },
	})

	it("round-trips through text", () => {
		const text = encodeView(view)
		expect(decodeView(text)).toEqual(view)
	})

	it("encodes equal views alike, whatever order their keys were written in", () => {
		const { hidden, ...rest } = view
		const reordered = { ...rest, hidden }
		expect(encodeView(reordered)).toBe(encodeView(view))
		expect(sameView(reordered, view)).toBe(true)
		expect(sameView(view, { ...view, groupBy: null })).toBe(false)
	})

	it("refuses text that isn't a view", () => {
		expect(decodeView("{")).toBeNull()
		expect(decodeView(JSON.stringify({ layout: "spreadsheet" }))).toBeNull()
	})

	it("fills in a partial view", () => {
		expect(viewOf({ groupBy: "status" }, "list")).toEqual({
			layout: "list",
			filter: { conditions: [], match: "all" },
			sort: [],
			groupBy: "status",
			hidden: [],
		})
		expect(viewOf(undefined).layout).toBe("table")
	})

	it("shows fields in the view's order without hidden ones", () => {
		const fields = [f("a", "text"), f("b", "text"), f("c", "text"), f("d", "text")]
		expect(visibleFields(fields, { order: ["c", "a"], hidden: ["b"] }).map((x) => x.key)).toEqual(["c", "a", "d"])
	})
})

describe("the shared keymap", () => {
	const shortcuts = [
		{ key: "s", field: "status" },
		{ key: "p", field: "priority" },
		{ key: "a", field: "assignee" },
	]
	const press = (key: string, mods: Partial<{ shift: boolean; alt: boolean; mod: boolean }> = {}) =>
		collectionIntent({ key, shift: false, alt: false, mod: false, ...mods }, shortcuts)

	it("moves with j and k, extending with Shift", () => {
		expect(press("j")).toEqual({ _tag: "Move", by: 1, extend: false })
		expect(press("k")).toEqual({ _tag: "Move", by: -1, extend: false })
		expect(press("J", { shift: true })).toEqual({ _tag: "Move", by: 1, extend: true })
	})

	it("selects with x and peeks with Space", () => {
		expect(press("x")).toEqual({ _tag: "Select" })
		expect(press(" ")).toEqual({ _tag: "Peek" })
	})

	it("opens a field's picker from the app's single keys", () => {
		expect(press("s")).toEqual({ _tag: "Shortcut", field: "status" })
		expect(press("A", { shift: true })).toBeNull()
		expect(press("q")).toBeNull()
	})

	it("leaves modified keys alone", () => {
		expect(press("j", { mod: true })).toBeNull()
		expect(press("x", { mod: true })).toBeNull()
		expect(press("s", { alt: true })).toBeNull()
	})

	it("applies a shortcut to the selection when the focused record is in it", () => {
		expect(shortcutTargets("b", ["a", "b"])).toEqual(["a", "b"])
		expect(shortcutTargets("c", ["a", "b"])).toEqual(["c"])
	})

	it("drops shortcuts for fields nobody can change here", () => {
		expect(
			usableShortcuts(
				[...shortcuts, { key: "t", field: "total" }, { key: "zz", field: "status" }],
				[f("status", "select"), f("total", "rollup", { readOnly: "Computed" }), f("assignee", "person")],
			).map((s) => s.key),
		).toEqual(["s", "a"])
	})

	it("words a refusal as a toast", () => {
		const toast = refusalToast("r1", { id: "x", prefix: "ENG-4", title: "Fix login", values: {} }, f("status", "select"), "Done needs an estimate.")
		expect(toast).toEqual({
			id: "refused:r1",
			title: "Couldn't change status",
			description: "ENG-4 Fix login: Done needs an estimate. The old value is back.",
			variant: "danger",
		})
	})
})
