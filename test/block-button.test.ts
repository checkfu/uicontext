import { describe, expect, it } from "vitest"
import { appSteps, type ButtonStep, rowEdits, stepFields } from "../src/domain/BlockButton.ts"
import type { Property } from "../src/domain/Record.ts"

const status: Property = { key: "status", label: "Status", kind: "select", options: [{ value: "Done", label: "Done" }] }
const closed: Property = { key: "closed", label: "Closed", kind: "date" }
const name: Property = { key: "title", label: "Name", kind: "text" }
const close: ButtonStep = { kind: "edit", set: [{ key: "status", to: { kind: "value", value: "Done" } }, { key: "closed", to: { kind: "today" } }] }
const context = { today: "2026-12-09", me: "ana" }

describe("a button that edits the page it's on", () => {
	it("sets the row's fields, in order", () => {
		expect(rowEdits([close], { fields: [name, status, closed] }, context)).toEqual({
			values: [{ key: "status", value: "Done" }, { key: "closed", value: "2026-12-09" }],
			problem: null,
		})
	})

	it("says why on a page that isn't a row", () => {
		expect(rowEdits([close], undefined, context)).toEqual({ values: [], problem: "“Edit this page” only works on a database’s row." })
		expect(rowEdits([{ kind: "insert", markdown: "- [ ] x" }], undefined, context).problem).toBeNull()
	})

	it("is a step the app runs, offering only fields a person sets by hand", () => {
		expect(appSteps({ steps: [{ kind: "insert", markdown: "" }, close] })).toEqual([close])
		expect(stepFields(close, [], { fields: [name, status, closed] }).map((f) => f.key)).toEqual(["status", "closed"])
		expect(stepFields(close, [], undefined)).toEqual([])
	})
})
