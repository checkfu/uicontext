import { Effect, Layer } from "effect"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import type { AiInput } from "../../src/domain/AiInput.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { CreateWithAiMessage, FileProposals, Propose } from "../../src/templates/issue-tracker/create-with-ai.ts"
import { proposeSample } from "../../src/templates/issue-tracker/domain/Proposals.ts"
import { Credits } from "../../src/templates/issue-tracker/services/Credits.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"
import { Proposals } from "../../src/templates/issue-tracker/services/Proposals.ts"
import { run as runHost } from "../hosts/native.ts"
import { CreateWithAiNoDeps } from "../../src/templates/issue-tracker/native/CreateWithAi.ts"

// Create with AI: what was written and attached becomes proposed issues; only the ones the person
// keeps are filed, into triage, with the files they came from.

const shot: AiInput = { id: "in-1", name: "Checkout error.png", type: "image/png", kind: "image", size: 2048, uri: "blob:1" }

const run = <A, E>(effect: Effect.Effect<A, E, Proposals | Issues | Credits>) =>
	effect.pipe(
		Effect.provide(Proposals.sample.pipe(Layer.provideMerge(Layer.mergeAll(Issues.sample, Credits.sample)))),
		Effect.provide(Layer.succeed(SampleLatency, 0)),
		Effect.runPromise,
	)

describe("issue tracker: Create with AI", () => {
	it("proposes one issue per thing written, and one per file when nothing is", () => {
		const written = proposeSample({ text: "Customers can't export the report, and the mobile menu covers the logo.", inputs: [shot] })
		expect(written.map((p) => p.title)).toEqual(["Customers can't export the report", "The mobile menu covers the logo"])
		expect(written[0]?.inputs).toEqual(["in-1"])
		expect(proposeSample({ text: "", inputs: [shot] }).map((p) => p.title)).toEqual(["Look into Checkout error"])
	})

	it("refuses an empty ask, and files a created issue into triage with its files", () =>
		run(Effect.gen(function* () {
			const proposals = yield* Proposals
			const issues = yield* Issues
			const empty = yield* Effect.flip(proposals.propose({ text: " ", inputs: [], team: "web" }))
			expect(empty.reason).toMatch(/Write something/u)
			const [first] = yield* proposals.propose({ text: "", inputs: [shot], team: "web" })
			const created = yield* issues.create({ title: first!.title, values: { team: "web", status: "triage" }, description: first!.description, files: [shot] })
			const detail = yield* issues.get(created.id)
			expect(detail.issue.values["status"]).toBe("triage")
			expect(detail.files.map((f) => [f.name, f.by])).toEqual([["Checkout error.png", "kwame"]])
		})))

	it("adds files to an issue that exists and removes one, each in its activity", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const created = yield* issues.create({ title: "Totals are off by a cent", values: { team: "web" } })
			yield* issues.addFiles(created.id, [{ id: "f1", name: "Receipt.png", type: "image/png", size: 900, uri: "blob:f1" }, { id: "f2", name: "Rules.pdf", type: "application/pdf", size: 1200, uri: "blob:f2" }])
			yield* issues.removeFile(created.id, "f1")
			const detail = yield* issues.get(created.id)
			expect(detail.files.map((f) => f.name)).toEqual(["Rules.pdf"])
			expect(detail.activity.map((a) => a.action).slice(-2)).toEqual(["added 2 files", "removed Receipt.png"])
		})))

	it("Story: proposes, leaves one out, retitles another, and files the rest", () =>
		runHost(Effect.gen(function* () {
			const s = yield* Story.make(CreateWithAiNoDeps, { team: "web" })
			s.send(CreateWithAiMessage.PressedPropose())
			expect(s.model.problem).toMatch(/Write something/u)
			s.send(CreateWithAiMessage.EditedText({ text: "Export fails. Menu overlaps." }))
			s.send(CreateWithAiMessage.Attached({ inputs: [shot] }))
			s.send(CreateWithAiMessage.PressedPropose()).resolve(Propose, [
				{ id: "p1", title: "Export fails", description: "x", inputs: ["in-1"] },
				{ id: "p2", title: "Menu overlaps", description: "y", inputs: [] },
			])
			s.send(CreateWithAiMessage.Ticked({ id: "p2", on: false }))
			s.send(CreateWithAiMessage.EditedTitle({ id: "p1", title: "Export to CSV fails" }))
			s.send(CreateWithAiMessage.PressedCreate()).resolve(FileProposals, [{ id: "p1", key: "WEB-90", reason: null }])
			expect(s.model.filed).toEqual({ p1: "WEB-90" })
			const created = s.current.emitted[0]
			expect(created?._tag === "Created" && created.keys).toEqual(["WEB-90"])
			s.emitted(created!)
		})))
})
