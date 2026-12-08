import { describe, expect, it } from "vitest"
import { csvTable, parseCsv } from "../src/domain/Csv.ts"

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
