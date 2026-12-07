import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { tableOf } from "../../src/templates/tables/domain/Base.ts"
import { TablesRoute } from "../../src/templates/tables/routes.ts"
import { Base } from "../../src/templates/tables/services/Base.ts"
import { sampleClock } from "../../src/templates/shared/clock.ts"

// the sample time, as the services read it
const sampleMillis = () => Effect.runSync(sampleClock)

// The database's sample service: what a backend must do for the template to work, checked against
// the in-memory implementation, and the routes every screen links with.

const run = <A, E>(effect: Effect.Effect<A, E, Base>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Base.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

describe("database: sample Base service", () => {
	it("lists both tables, their fields and saved views", () =>
		run(Effect.gen(function* () {
			const base = yield* Base
			expect((yield* base.records("Companies")).length).toBe(10)
			expect((yield* base.records("Contacts")).length).toBe(10)
			expect((yield* base.views("Companies")).map((v) => v.id)).toEqual(["companies", "pipeline", "renewals", "big", "intake"])
			const relation = (yield* base.fields("Contacts")).find((f) => f.key === "company")
			expect(relation?.options?.length).toBe(10)
		})))

	it("keeps both sides of a relation in step and recomputes the rollup", () =>
		run(Effect.gen(function* () {
			const base = yield* Base
			yield* base.update("Contacts", { id: "p1", key: "company", value: ["c1"] })
			const fieldwork = (yield* base.record("Companies", "c1")).record
			expect(fieldwork.values["contacts"]).toContain("p1")
			expect(fieldwork.values["people"]).toBe(3)
			const morrow = (yield* base.record("Companies", "c0"))
			expect(morrow.links.map((r) => r.id)).not.toContain("p1")
		})))

	it("refuses Won without a contract, and recomputes the formula", () =>
		run(Effect.gen(function* () {
			const base = yield* Base
			const refused = yield* Effect.flip(base.update("Companies", { id: "c5", key: "stage", value: "won" }))
			expect(refused).toMatchObject({ _tag: "RecordRefused", reason: "Attach a signed contract to Paper Plane before moving it to Won." })
			const changed = yield* base.update("Companies", { id: "c0", key: "headcount", value: 48 })
			expect(changed.values["perSeat"]).toBe(1000)
			expect((yield* Effect.flip(base.record("Companies", "nope")))._tag).toBe("RecordNotFound")
		})))

	it("creates, and deletes records with their links", () =>
		run(Effect.gen(function* () {
			const base = yield* Base
			const created = yield* base.create("Companies", { title: "  Atlas  ", values: { stage: "lead", headcount: 12 } })
			expect(created).toMatchObject({ title: "Atlas", values: { stage: "lead", headcount: 12 } })
			yield* base.remove("Companies", ["c1"])
			expect((yield* base.records("Companies")).some((r) => r.id === "c1")).toBe(false)
			expect((yield* base.record("Contacts", "p0")).record.values["company"]).toEqual([])
		})))

	it("saves and deletes fields and views", () =>
		run(Effect.gen(function* () {
			const base = yield* Base
			yield* base.saveField("Contacts", { key: "city", label: "City", kind: "text" })
			expect((yield* base.fields("Contacts")).some((f) => f.key === "city")).toBe(true)
			yield* base.deleteField("Contacts", "city")
			expect((yield* base.fields("Contacts")).some((f) => f.key === "city")).toBe(false)
			const [all] = yield* base.views("Contacts")
			const saved = yield* base.saveView("Contacts", { id: null, label: "Mine", view: all!.view })
			expect((yield* base.views("Contacts")).at(-1)?.id).toBe(saved.id)
			yield* base.deleteView("Contacts", saved.id)
			expect((yield* base.views("Contacts")).some((v) => v.id === saved.id)).toBe(false)
		})))

	it("answers, applies and undoes the assistant's proposals through the same rules", () =>
		run(Effect.gen(function* () {
			const base = yield* Base
			yield* base.ask({ text: "How is the pipeline?", mode: "ask", at: "2026-11-30T14:00:00.000Z" })
			expect((yield* base.assistant).messages.at(-1)?.body).toContain("negotiation")
			const refused = yield* Effect.flip(base.accept(["harbor-won", "northline-arr"]))
			expect(refused.reason).toContain("Harbor & Pine")
			expect((yield* base.record("Companies", "c3")).record.values["arr"]).toBe(64000)
			yield* base.undo("northline-arr")
			expect((yield* base.record("Companies", "c3")).record.values["arr"]).toBe(null)
			const statuses = (yield* base.assistant).changes.map((c) => [c.id, c.status])
			expect(statuses).toContainEqual(["northline-arr", "undone"])
			expect(statuses).toContainEqual(["harbor-won", "proposed"])
			expect(yield* base.proposalTarget("grace-role")).toEqual({ table: "Contacts", id: "p6" })
		})))
})

describe("database: routes", () => {
	it("prints and parses every screen", () => {
		expect(TablesRoute.print(TablesRoute.Table({ params: { table: "contacts" } }))).toBe("/tables/contacts")
		expect(TablesRoute.print(TablesRoute.View({ params: { table: "companies", view: "pipeline" } }))).toBe("/tables/companies/views/pipeline")
		expect(TablesRoute.print(TablesRoute.Record({ params: { table: "companies", id: "c1" } }))).toBe("/tables/companies/records/c1")
		expect(tableOf("contacts")).toBe("Contacts")
		expect(tableOf("nope")).toBe(undefined)
		const unknown = TablesRoute.parse("/nowhere/at/all")
		expect(unknown._tag === "Some" && unknown.value._tag).toBe("NotFound")
	})
})

describe("database: sample dates", () => {
	it("move to today, keeping their distance from when the sample was written", () =>
		run(Effect.gen(function* () {
			const base = yield* Base
			const fieldwork = (yield* base.records("Companies")).find((r) => r.title === "Fieldwork")!
			// written as renewing 18 days after the sample's day
			const days = (Date.parse(String(fieldwork.values["renewal"])) - Date.parse(new Date(sampleMillis()).toISOString().slice(0, 10))) / 86_400_000
			expect(days).toBe(18)
		})))
})
