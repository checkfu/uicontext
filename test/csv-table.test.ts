import { describe, expect, it } from "vitest"
import { csvTable, mergeCsvRecords, parseCsv, toCsv } from "../src/domain/Csv.ts"

describe("a CSV as a database", () => {
	it("takes the first column as titles and reads each other column's kind from its values", () => {
		const csv = parseCsv("Name,Stage,Seats,Renews,Active,Notes\nAcme,Trial,12,2027-01-04,yes,Big\nBolt,Paid,4,2027-03-01,no,\nCove,Paid,30,2027-02-11,yes,Asked for SSO\nDune,Trial,8,2027-05-20,no,\n")
		const table = csvTable(csv, (n) => `r${n}`)
		expect(table.title).toBe("Name")
		expect(table.fields.map((f) => [f.label, f.kind])).toEqual([["Stage", "select"], ["Seats", "number"], ["Renews", "date"], ["Active", "checkbox"], ["Notes", "text"]])
		expect(table.fields[0]!.options?.map((o) => o.value)).toEqual(["Trial", "Paid"])
		expect(table.items[2]).toEqual({ id: "r2", title: "Cove", values: { "stage-1": "Paid", "seats-2": 30, "renews-3": "2027-02-11", "active-4": true, "notes-5": "Asked for SSO" } })
	})
})

describe("a CSV written", () => {
	it("quotes what needs it, keeps formulas as text, and reads back as written", () => {
		const text = toCsv(["Workflow", "Runs", "Note"], [["Leads, big ones", 12, "said \"hi\""], ["=SUM(A1)", 3, null], ["-4 tasks", -4, "line\nbreak"]])
		expect(text.split("\r\n")[1]).toBe('"Leads, big ones",12,"said ""hi"""')
		expect(text.endsWith("\r\n")).toBe(true)
		const back = parseCsv(text)
		expect(back.headers).toEqual(["Workflow", "Runs", "Note"])
		expect(back.rows.map((r) => r[0])).toEqual(["Leads, big ones", "'=SUM(A1)", "'-4 tasks"])
		// a number is a number, even a negative one; only text that looks like a formula is kept as text
		expect(back.rows[2]![1]).toBe("-4")
	})
})

describe("a CSV into rows that exist", () => {
	const items = [{ id: "a", title: "Room views" }, { id: "b", title: "Pilot" }, { id: "c", title: "pilot" }]
	const records = [{ title: "room views ", values: { status: "done" } }, { title: "New row", values: {} }, { title: "PILOT", values: { owner: "ana" } }]

	it("updates rows named like existing ones, ignoring case, and adds the rest", () => {
		expect(mergeCsvRecords(records, items, true)).toEqual({
			adds: [{ title: "New row", values: {} }],
			updates: [{ item: "a", values: { status: "done" } }, { item: "b", values: { owner: "ana" } }],
		})
	})

	it("adds every row when not updating", () => {
		expect(mergeCsvRecords(records, items, false)).toEqual({ adds: records, updates: [] })
	})
})
