import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { fieldProblems, fromJsonSchema, SchemaEditor, type SchemaField, toJsonSchema } from "../src/SchemaEditor.ts"
import { coveringSelection, pathTo, TreeSelect } from "../src/TreeSelect.ts"
import { combinations, rebuildVariants, VariantEditor } from "../src/VariantEditor.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("variant editor", () => {
	const options = [{ name: "Size", values: ["S", "M"] }, { name: "Color", values: ["Black", "Sand"] }]

	it("makes every combination, first option slowest", () => {
		expect(combinations(options)).toEqual([["S", "Black"], ["S", "Sand"], ["M", "Black"], ["M", "Sand"]])
		expect(combinations([])).toEqual([[]])
		expect(combinations([{ name: "Size", values: [] }])).toEqual([[]])
	})

	it("keeps rows as options change, and new rows start at the price", () => {
		const rows = rebuildVariants(options, [{ values: ["S", "Black"], price: 40, sku: "A", stock: 3, offered: true }], 48)
		expect(rows.find((r) => r.values.join() === "S,Black")).toMatchObject({ price: 40, sku: "A", stock: 3 })
		expect(rows.find((r) => r.values.join() === "M,Sand")).toMatchObject({ price: 48, sku: "", stock: 0 })
		// adding an option carries a row over to its first value
		const before = rebuildVariants([{ name: "Size", values: ["S"] }], [{ values: ["S"], price: 30, sku: "B", stock: 1, offered: true }], 48)
		const after = rebuildVariants([{ name: "Size", values: ["S"] }, { name: "Color", values: ["Black", "Sand"] }], before, 48)
		expect(after[0]).toMatchObject({ values: ["S", "Black"], price: 30, sku: "B" })
		expect(after[1]).toMatchObject({ values: ["S", "Sand"], price: 48 })
	})

	it("draws a row per variant, grouped by the first option, with a summary", async () => {
		const html = await ssr(page((h) => VariantEditor(h, {
			props: { label: "Variants", value: { options, variants: rebuildVariants(options, [], 48) }, price: 48, locale: "en-US" },
		})), {})
		expect(html).toContain("aria-label=\"Price, M / Sand\"")
		expect(textOf(html)).toContain("4 variants · 4 offered")
		expect(textOf(html)).toContain("S · 2")
	})

	it("takes a compare-at price, marked when it isn't above the price, and keeps fixed options' names", async () => {
		const value = { options, variants: rebuildVariants(options, [], 48).map((v, i) => ({ ...v, compareAt: i === 0 ? 40 : 60 })) }
		const html = await ssr(page((h) => VariantEditor(h, {
			props: { label: "Variants", value, price: 48, locale: "en-US", compareAt: true, fixedOptions: true, suggestions: { Size: ["S", "M", "L"] } },
		})), {})
		expect(html).toContain("aria-label=\"Compare at, S / Black\"")
		expect(html.match(/aria-label="Compare at, [^"]+"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*aria-label="Compare at, [^"]+"/g)?.length).toBe(1)
		// no name fields or Remove buttons: the app owns the options
		expect(textOf(html)).not.toContain("Remove")
		expect(textOf(html)).not.toContain("Add another option")
	})
})

describe("tree select", () => {
	const nodes = [
		{ id: "eng", label: "Engineering", parent: null },
		{ id: "platform", label: "Platform", parent: "eng" },
		{ id: "web", label: "Web", parent: "eng" },
		{ id: "design", label: "Design", parent: null },
	]

	it("writes the path to a node", () => {
		expect(pathTo(nodes, "platform")).toEqual(["Engineering", "Platform"])
		expect(pathTo(nodes, "nope")).toEqual([])
	})

	it("names the fewest nodes that cover a selection", () => {
		expect(coveringSelection(nodes, ["eng", "platform", "web", "design"])).toEqual(["eng", "design"])
		expect(coveringSelection(nodes, ["platform"])).toEqual(["platform"])
	})

	it("shows the path in the field, and a popover with the tree", async () => {
		const html = await ssr(page((h) => TreeSelect(h, { props: { label: "Team", nodes, value: ["platform"] } })), {})
		expect(textOf(html)).toContain("Engineering › Platform")
		expect(html).toContain("role=\"tree\"")
		expect(html).toContain("aria-selected=\"true\"")
		const many = await ssr(page((h) => TreeSelect(h, { props: { label: "Teams", nodes, value: ["platform"], multiple: true } })), {})
		expect(many).toContain("aria-checked=\"mixed\"")
	})
})

describe("schema editor", () => {
	const fields: ReadonlyArray<SchemaField> = [
		{ id: "a", parent: null, name: "title", type: "string", description: "What's wrong", required: true },
		{ id: "b", parent: null, name: "lines", type: "array", items: "object", description: "", required: false },
		{ id: "c", parent: "b", name: "qty", type: "integer", description: "", required: true },
		{ id: "d", parent: null, name: "kind", type: "enum", values: ["bug", "idea"], description: "", required: false },
	]

	it("makes a JSON Schema, and reads one back", () => {
		const json = toJsonSchema(fields)
		expect(json).toEqual({
			type: "object",
			properties: {
				title: { type: "string", description: "What's wrong" },
				lines: { type: "array", items: { type: "object", properties: { qty: { type: "integer" } }, required: ["qty"], additionalProperties: false } },
				kind: { type: "string", enum: ["bug", "idea"] },
			},
			required: ["title"],
			additionalProperties: false,
		})
		const back = fromJsonSchema(json)
		expect(back.map((f) => [f.name, f.type, f.required])).toEqual([["title", "string", true], ["lines", "array", false], ["qty", "integer", true], ["kind", "enum", false]])
		expect(toJsonSchema(back)).toEqual(json)
	})

	it("finds names that clash or can't be used, and choices without values", () => {
		const problems = fieldProblems([
			...fields,
			{ id: "e", parent: null, name: "title", type: "string", description: "", required: false },
			{ id: "f", parent: null, name: "2nd", type: "string", description: "", required: false },
			{ id: "g", parent: null, name: "pick", type: "enum", values: [], description: "", required: false },
			{ id: "h", parent: "b", name: "title", type: "string", description: "", required: false },
		])
		expect(problems.get("e")).toContain("Another field here")
		expect(problems.get("f")).toContain("starting with a letter")
		expect(problems.get("g")).toContain("values")
		expect(problems.has("h")).toBe(false)
	})

	it("draws each field with its type and nested fields", async () => {
		const html = await ssr(page((h) => SchemaEditor(h, { props: { label: "Parameters", value: fields } })), {})
		expect(html).toContain("aria-label=\"Type of lines\"")
		expect(html).toContain("Add a field to lines")
		expect(textOf(html)).toContain("4 fields, ready to use.")
	})
})
