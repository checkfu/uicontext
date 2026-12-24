import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { LARGE_PASTE, parsePastedRecords, pasteRefusal } from "../src/domain/PastedRecords.ts"
import { everything } from "../src/templates/automation-builder/domain/AuditLog.ts"
import { SEND_AT_ONCE } from "../src/templates/automation-builder/domain/Workflow.ts"
import { WorkflowRoute } from "../src/templates/automation-builder/routes.ts"
import { sendChoices, sendPreview } from "../src/templates/automation-builder/sendRecords.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { seedWorkflows } from "../src/templates/automation-builder/services/seed.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// Send records: run a workflow once for each record a person pastes, as if its trigger had just seen it.

const at = "2026-12-01T10:00:00.000Z"
const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))
const hire = seedWorkflows.find((w) => w.id === "new-hire")!

/** The quickest of five runs, so a busy machine doesn't slow one side of a comparison. */
const quickest = (work: () => unknown) =>
	Math.min(...Array.from({ length: 5 }, () => {
		const start = performance.now()
		work()
		return performance.now() - start
	}))

describe("send records", () => {
	it("reads CSV from a spreadsheet or a JSON list, and says what's wrong with anything else", () => {
		expect(parsePastedRecords("Full name;Email\n\"Lovelace, Ada\";ada@example.com\n")).toEqual({ ok: true, records: [{ "Full name": "Lovelace, Ada", Email: "ada@example.com" }] })
		expect(parsePastedRecords("[{\"name\":\"Ada\",\"age\":36,\"tags\":[\"a\"]}]")).toEqual({ ok: true, records: [{ name: "Ada", age: "36", tags: "[\"a\"]" }] })
		expect(parsePastedRecords("[1, 2]")).toMatchObject({ ok: false, reason: expect.stringContaining("object") })
		expect(parsePastedRecords("[{\"name\": }]")).toMatchObject({ ok: false, reason: expect.stringContaining("JSON") })
		expect(parsePastedRecords("name\n")).toMatchObject({ ok: false, reason: expect.stringContaining("header row") })
		expect(parsePastedRecords(`n\n${"x\n".repeat(3)}`, 2)).toMatchObject({ ok: false, reason: expect.stringContaining("at most 2") })
	})

	it("keeps three megabytes of rows out of the field, counted without reading them; lets the rest in", () => {
		const rows = ["name,email", ...Array.from({ length: 80_000 }, (_, i) => `Guest ${i},guest${i}@example.com`)].join("\n")
		expect(rows.length).toBeGreaterThan(2_500_000)
		expect(pasteRefusal(rows, 500)).toBe("That’s 80,000 records. Send at most 500 at a time.")
		expect(quickest(() => pasteRefusal(rows, 500))).toBeLessThan(quickest(() => parsePastedRecords(rows, 80_000)) / 2)
		expect(pasteRefusal(`${rows}\n`, 500)).toBe("That’s 80,000 records. Send at most 500 at a time.")
		// small pastes, JSON and quoted CSV go in the field, for the parse to read
		expect(pasteRefusal("name\nAda\n", 500)).toBeNull()
		expect(pasteRefusal(`[${"{\"n\":1},".repeat(LARGE_PASTE / 4)}{}]`, 500)).toBeNull()
		expect(pasteRefusal(`name\n${"\"Ada\"\n".repeat(LARGE_PASTE / 4)}`, 500)).toBeNull()
		// big rows, few of them: in
		expect(pasteRefusal(`name\n${"x".repeat(LARGE_PASTE)}\n`, 500)).toBeNull()
	})

	it("refuses fifty thousand pasted rows without reading each one, and reads a quoted CSV in full", () => {
		const rows = ["name,email", ...Array.from({ length: 50_000 }, (_, i) => `Guest ${i},guest${i}@example.com`)].join("\n")
		expect(parsePastedRecords(rows, 500)).toEqual({ ok: false, reason: "That’s 50,000 records. Send at most 500 at a time." })
		expect(quickest(() => parsePastedRecords(rows, 500))).toBeLessThan(quickest(() => parsePastedRecords(rows, 50_000)) / 2)
		const quoted = ["name,note", "Ada,\"two\nlines\"", "Grace,one"].join("\n")
		expect(parsePastedRecords(quoted, 1)).toEqual({ ok: false, reason: "That’s 2 records. Send at most 1 at a time." })
	})

	it("matches the records' fields to the trigger's by path or label, and says how many wait", () => {
		const preview = sendPreview(`Full name,email,team\n${Array.from({ length: SEND_AT_ONCE + 3 }, (_, i) => `P${i},p${i}@example.com,Ops`).join("\n")}`, hire.steps[0])
		expect(preview).toMatchObject({ _tag: "Ready", matched: [{ path: "name" }, { path: "email" }], extra: ["team"] })
		if (preview._tag !== "Ready") return
		expect(preview.summary).toBe(`${SEND_AT_ONCE + 3} records fill Full name, Email. ${SEND_AT_ONCE} run now; 3 wait for you to run them.`)
		expect(sendPreview("  ", hire.steps[0])._tag).toBe("Empty")
	})

	it("runs the first records with their data, holds the rest, and logs the send", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const records = Array.from({ length: SEND_AT_ONCE + 2 }, (_, i) => ({ "Full name": `Person ${i}`, Email: `p${i}@example.com` }))
			const sent = yield* workflows.send("new-hire", records, at)
			expect(sent).toMatchObject({ total: SEND_AT_ONCE + 2, started: SEND_AT_ONCE, held: 2, title: "New hire onboarding" })
			const runs = (yield* workflows.runs("new-hire")).filter((r) => r.trigger === "Sent records")
			expect(runs).toHaveLength(SEND_AT_ONCE)
			const one = yield* workflows.run("new-hire", runs.at(-1)!.id)
			expect(one?.input.find((f) => f.path === "name")?.value).toBe("Person 0")
			expect((yield* workflows.held("new-hire")).map((e) => [e.label, e.cause])).toEqual([[`Person ${SEND_AT_ONCE}`, "send"], [`Person ${SEND_AT_ONCE + 1}`, "send"]])
			expect((yield* workflows.sends)[0]?.id).toBe(sent.id)
			expect((yield* workflows.auditExport(everything))[0]).toMatchObject({ action: `Sent ${SEND_AT_ONCE + 2} records`, target: { label: "New hire onboarding" } })
		})))

	it("holds every record sent to a workflow that's off, and still offers it once picked", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			yield* workflows.setOn("new-hire", false)
			const sent = yield* workflows.send("new-hire", [{ name: "Ada" }, { name: "Grace" }], at)
			expect(sent).toMatchObject({ started: 0, held: 2 })
			expect((yield* workflows.held("new-hire")).map((e) => e.cause)).toEqual(["off", "off"])
			const list = yield* workflows.list
			expect(sendChoices(list, undefined).some((w) => w.id === "new-hire")).toBe(false)
			expect(sendChoices(list, "new-hire").some((w) => w.id === "new-hire")).toBe(true)
		})))

	it("refuses a workflow that was never published", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const draft = yield* workflows.create({ title: "Draft" })
			const failed = yield* Effect.flip(workflows.send(draft.id, [{ a: "1" }], at))
			expect(failed._tag).toBe("NeverPublished")
		})))

	it("has a page that opens on a workflow", () => {
		expect(WorkflowRoute.print(WorkflowRoute.Send({ search: { workflow: "new-hire" } }))).toBe("/send?workflow=new-hire")
	})
})
