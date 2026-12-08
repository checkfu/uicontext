import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { parseCsv, toCsv } from "../../src/templates/crm/components/csv.ts"
import { parseAmount } from "../../src/templates/crm/components/NewDeal.ts"
import { isOpen, weighted } from "../../src/templates/crm/domain/Crm.ts"
import { checkRows } from "../../src/templates/crm/domain/Import.ts"
import { CrmRoute } from "../../src/templates/crm/routes.ts"
import { Crm, CrmFixture } from "../../src/templates/crm/services/Crm.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// The CRM's sample service: what a backend must do for the template to work, checked against the
// in-memory implementation, and the pure pieces the pages lean on (CSV, amounts, import checks).

const run = <A, E>(effect: Effect.Effect<A, E, Crm>, fixture: "sample" | "worst" | "empty" = "sample") =>
	Effect.runPromise(effect.pipe(Effect.provide(Crm.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(CrmFixture, fixture)))))))

describe("crm: sample Crm service", () => {
	it("holds 40 companies, 80 people and 60 deals, each deal tied to a real company and its people", () =>
		run(Effect.gen(function* () {
			const crm = yield* Crm
			const companies = yield* crm.companies
			const people = yield* crm.people
			const deals = yield* crm.deals
			expect([companies.length, people.length, deals.length]).toEqual([40, 80, 60])
			for (const deal of deals) {
				expect(companies.some((c) => c.id === deal.company)).toBe(true)
				for (const contact of deal.contacts) expect(people.find((p) => p.id === contact)?.company).toBe(deal.company)
			}
			// no two people share a name, and every open deal but a few has a next step
			expect(new Set(people.map((p) => p.name)).size).toBe(people.length)
			expect(deals.filter((d) => isOpen(d.stage) && d.nextStep === null).length).toBeGreaterThan(0)
			expect(deals.filter((d) => isOpen(d.stage) && d.nextStep === null).length).toBeLessThan(8)
		})))

	it("moves a deal, records the stage change, and refuses Won without an amount", () =>
		run(Effect.gen(function* () {
			const crm = yield* Crm
			const deals = yield* crm.deals
			const lead = deals.find((d) => d.stage === "lead" && d.amount !== null)!
			yield* crm.update({ kind: "deal", id: lead.id, key: "stage", value: "proposal" })
			const detail = yield* crm.deal(lead.id)
			expect(detail.deal.stage).toBe("proposal")
			expect(detail.touches[0]).toMatchObject({ kind: "stage", from: "lead", to: "proposal" })
			const noAmount = deals.find((d) => d.amount === null)!
			const refused = yield* Effect.flip(crm.update({ kind: "deal", id: noAmount.id, key: "stage", value: "won" }))
			expect(refused).toMatchObject({ _tag: "CrmRefused", reason: `Add an amount to ${noAmount.name} before marking it Won.` })
			// winning closes it and clears the next step
			yield* crm.update({ kind: "deal", id: lead.id, key: "stage", value: "won" })
			const won = (yield* crm.deal(lead.id)).deal
			expect([won.closedAt !== null, won.nextStep]).toEqual([true, null])
		})))

	it("creates a deal with a new company, and refuses one without a name", () =>
		run(Effect.gen(function* () {
			const crm = yield* Crm
			const deal = yield* crm.createDeal({ name: "  Atlas pilot ", company: { _tag: "New", name: "Atlas Freight" }, stage: "qualified", amount: 24000, closeDate: "2027-01-15", owner: "priya" })
			expect(deal).toMatchObject({ name: "Atlas pilot", stage: "qualified", amount: 24000 })
			expect((yield* crm.companies).some((c) => c.id === deal.company && c.name === "Atlas Freight")).toBe(true)
			const refused = yield* Effect.flip(crm.createDeal({ name: " ", company: { _tag: "Existing", id: "co1" }, stage: "lead", amount: null, closeDate: "2027-01-15", owner: "priya" }))
			expect(refused.reason).toBe("Give the deal a name.")
		})))

	it("logs touches, which update a person's last touch, and keeps tasks", () =>
		run(Effect.gen(function* () {
			const crm = yield* Crm
			const deal = (yield* crm.deals).find((d) => d.contacts.length > 0)!
			yield* crm.log({ kind: "call", deal: deal.id, company: deal.company, people: deal.contacts, subject: "", body: "Agreed on 40 seats.", minutes: 20 })
			const person = yield* crm.person(deal.contacts[0]!)
			expect(person.touches[0]).toMatchObject({ kind: "call", subject: "Call", minutes: 20 })
			expect(person.person.lastTouch).toBe(person.touches[0]!.at)
			expect((yield* Effect.flip(crm.log({ kind: "note", deal: null, company: null, people: [], subject: " ", body: "" }))).reason).toContain("Write what happened")
			const task = yield* crm.createTask({ title: "Send the order form", due: "2026-12-04", deal: deal.id, person: null })
			yield* crm.setTaskDone(task.id, true)
			expect((yield* crm.tasks).find((t) => t.id === task.id)?.done).toBe(true)
		})))

	it("imports people, adds unknown companies and skips emails already on file", () =>
		run(Effect.gen(function* () {
			const crm = yield* Crm
			const existing = (yield* crm.people)[0]!
			const result = yield* crm.importPeople([
				{ name: "Rosa Delacroix", email: "rosa@harbourline.example", title: "Head of Operations", phone: "", company: "Harbourline Shipping" },
				{ name: "Copy", email: existing.email.toUpperCase(), title: "", phone: "", company: "" },
				{ name: "Theo", email: "theo@copperline.example", title: "", phone: "", company: "copperline analytics" },
			])
			expect(result).toEqual({ created: 2, companies: 1, duplicates: 1 })
			expect((yield* crm.people).find((p) => p.name === "Theo")?.company).toBe("co2")
		})))

	it("starts empty, or with a thousand more deals in the worst case", async () => {
		expect(await run(Effect.gen(function* () { return yield* (yield* Crm).deals }), "empty")).toEqual([])
		const worst = await run(Effect.gen(function* () { return yield* (yield* Crm).deals }), "worst")
		expect(worst.length).toBe(1060)
		expect(worst.some((d) => d.amount === 12_500_000)).toBe(true)
	})
})

describe("crm: pure pieces", () => {
	it("reads CSV with quotes, semicolons and a byte-order mark, and writes it back", () => {
		expect(parseCsv("﻿Name;Email\n\"Okoye, Adaeze\";a@b.example\r\n\n\"Say \"\"hi\"\"\";\n")).toEqual([["Name", "Email"], ["Okoye, Adaeze", "a@b.example"], ["Say \"hi\"", ""]])
		expect(toCsv(["A", "B"], [["x, y", 3], [null, " pad"]])).toBe("A,B\r\n\"x, y\",3\r\n,\" pad\"\r\n")
	})

	it("reads amounts as people type them", () => {
		expect([parseAmount("48,500"), parseAmount("$48.5k"), parseAmount(" "), parseAmount("1.2m"), parseAmount("lots")]).toEqual([48500, 48500, null, 1200000, "invalid"])
	})

	it("flags import rows without a name or with a bad email, and duplicates", () => {
		const rows = [["Name", "Email"], ["Ada", "ada@x.example"], ["", "b@x.example"], ["Bad", "nope"], ["Ada again", "ADA@x.example"], ["Known", "k@x.example"]]
		const checked = checkRows(rows, ["name", "email"], new Set(["k@x.example"]))
		expect(checked.map((c) => [c.line, c.problem, c.skip])).toEqual([
			[2, null, null], [3, "No name", null], [4, "“nope” isn’t an email address", null], [5, null, "Listed twice in the file"], [6, null, "Already a contact"],
		])
	})

	it("weights the forecast by each stage's odds", () => {
		expect([weighted({ amount: 100000, stage: "proposal" }), weighted({ amount: null, stage: "negotiation" }), weighted({ amount: 10, stage: "lost" })]).toEqual([50000, 0, 0])
	})

	it("prints and parses every route", () => {
		for (const route of [CrmRoute.Pipeline(), CrmRoute.Deal({ params: { id: "d1" } }), CrmRoute.DealsView({ params: { view: "won" } }), CrmRoute.Email({ params: { id: "t4" } }), CrmRoute.Import()]) {
			const parsed = CrmRoute.parse(CrmRoute.print(route))
			expect(parsed._tag === "Some" ? parsed.value._tag : "None").toBe(route._tag)
		}
	})
})
