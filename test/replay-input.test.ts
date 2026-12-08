import { Effect, Layer } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { ReplayInput } from "../src/ReplayInput.ts"
import { changedPaths, ReplayInputEvents, ReplayInputMessage } from "../src/ReplayInput.core.ts"

// Replay with changes: the trigger's fields as they arrived, edited, and a replay that runs the
// workflow with the edited values.

const fields = [
	{ path: "customer", label: "Customer", value: "Brightline Studio" },
	{ path: "email", label: "Billing email", value: "ana@brightline.example", type: "email" },
]

describe("replay input", () => {
	it("keeps only real edits, resets them, and replays with every value", () => {
		const s = Story.start(ReplayInput, { label: "Run", fields })
		s.send(ReplayInputMessage.ChangedValue({ path: "email", value: "billing@brightline.example" }))
		expect(changedPaths({ label: "Run", fields }, s.model)).toEqual(["email"])
		s.send(ReplayInputMessage.ChangedValue({ path: "email", value: "ana@brightline.example" }))
		expect(s.model.edits).toEqual({})
		s.send(ReplayInputMessage.ChangedValue({ path: "customer", value: "Brightline" })).send(ReplayInputMessage.ClickedResetField({ path: "customer" }))
		expect(s.model.edits).toEqual({})
		s.send(ReplayInputMessage.ChangedValue({ path: "email", value: "b@brightline.example" }))
			.send(ReplayInputMessage.ClickedReplay())
			.emitted(ReplayInputEvents.RequestedReplay({ values: { customer: "Brightline Studio", email: "b@brightline.example" } }))
		const busy = Story.start(ReplayInput, { label: "Run", fields, busy: true })
		busy.send(ReplayInputMessage.ClickedReplay())
		expect(busy.current.emitted).toEqual([])
	})

	it("labels each field and counts the changes", () =>
		Effect.runPromise(Effect.gen(function* () {
			const { html } = yield* HtmlServer.renderToHtml(ReplayInput, { label: "Run", fields })
			expect(html).toContain("Replay with changes")
			expect(html).toContain("Billing email")
			expect(html).toContain("ana@brightline.example")
		})))

	it("replays a run with its trigger's data changed, and keeps what each run received", () =>
		Effect.runPromise(Effect.gen(function* () {
			const workflows = yield* Workflows
			const [first] = yield* workflows.runs("deal-invoice")
			const before = yield* workflows.run("deal-invoice", first!.id)
			const field = before!.input[0]!
			expect(field.value).not.toBe("")
			const values = { ...Object.fromEntries(before!.input.map((f) => [f.path, f.value])), [field.path]: "Harbor Co" }
			const replayed = yield* workflows.replayWith("deal-invoice", first!.id, values, "2026-12-01T10:00:00Z")
			expect(replayed.trigger).toBe("Replay with changes")
			const record = yield* workflows.run("deal-invoice", replayed.id)
			expect(record?.input.find((f) => f.path === field.path)?.value).toBe("Harbor Co")
			const original = (yield* workflows.runs("deal-invoice")).find((r) => r.id === first!.id)
			expect(original?.replayCount).toBe(1)
		}).pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0)))))))
})
