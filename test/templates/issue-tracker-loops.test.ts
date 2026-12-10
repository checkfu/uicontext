import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { loopEditorProps, runSummary, triggerText } from "../../src/templates/issue-tracker/domain/Loops.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"
import { Credits } from "../../src/templates/issue-tracker/services/Credits.ts"
import { Loops } from "../../src/templates/issue-tracker/services/Loops.ts"

// Loops: agents that work on their own. An edit publishes the next version, a paused loop doesn't run,
// an issue loop looks at the issues that match it, and only a failed run runs again.

const run = <A, E>(effect: Effect.Effect<A, E, Loops | Issues | Credits | TestClock.TestClock>) =>
	effect.pipe(
		Effect.provide(Loops.sample.pipe(Layer.provideMerge(Layer.mergeAll(Issues.sample, Credits.sample)))),
		Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
		Effect.runPromise,
	)

describe("issue tracker: loops", () => {
	it("says what starts a loop, and offers conditions only for issue loops", () =>
		run(Effect.gen(function* () {
			const { loops } = yield* (yield* Loops).state
			const [sweep, steps] = loops
			expect(triggerText(sweep!)).toBe("Every week")
			expect(triggerText(steps!)).toBe("When an issue has Bug")
			expect(triggerText({ ...steps!, priority: "urgent" })).toBe("When an issue is Urgent and has Bug")
			expect(loopEditorProps(sweep!, null).choices?.map((c) => c.id)).toEqual(["trigger", "every", "scope"])
			expect(loopEditorProps(steps!, null).choices?.map((c) => c.id)).toEqual(["trigger", "priority", "label", "scope"])
		})))

	it("publishes a version per edit, and refuses a run while paused", () =>
		run(Effect.gen(function* () {
			const loops = yield* Loops
			const id = yield* loops.change({ _tag: "Create", name: "Stale sweep", instructions: "Close issues nobody touched in 90 days." })
			yield* loops.change({ _tag: "Choose", id, choice: "trigger", value: "issue" })
			yield* loops.change({ _tag: "Choose", id, choice: "priority", value: "urgent" })
			const made = (yield* loops.state).loops.find((l) => l.id === id)
			expect([made?.trigger, made?.priority, made?.version]).toEqual(["issue", "urgent", 3])
			const refused = yield* Effect.flip(loops.change({ _tag: "Choose", id, choice: "every", value: "5" }))
			expect(refused.reason).toBe("That isn't one of the choices.")
			yield* loops.change({ _tag: "Pause", id, paused: true })
			expect((yield* Effect.flip(loops.change({ _tag: "Run", id }))).reason).toMatch(/paused/u)
			expect((yield* Effect.flip(loops.change({ _tag: "Create", name: " ", instructions: "x" }))).reason).toBe("Give the loop a name.")
		})))

	it("runs an issue loop over the issues that match, and runs a failed run again", () =>
		run(Effect.gen(function* () {
			const loops = yield* Loops
			const ran = yield* loops.change({ _tag: "Run", id: "steps" })
			const book = yield* loops.state
			const latest = book.runs.find((r) => r.id === ran)
			expect(latest).toMatchObject({ loop: "steps", status: "succeeded", cause: "Run now", version: 1 })
			expect(latest?.note).toMatch(/^Looked at \d+ matching issues: WEB-/u)
			const failed = book.runs.find((r) => r.status === "failed")!
			expect(runSummary(failed).can).toEqual(["replay"])
			expect((yield* Effect.flip(loops.change({ _tag: "Retry", run: ran }))).reason).toBe("Only a failed run can run again.")
			const again = yield* loops.change({ _tag: "Retry", run: failed.id })
			expect((yield* loops.state).runs.find((r) => r.id === again)?.cause).toBe(`Again: ${failed.cause}`)
		})))

	it("starts an issue loop the moment an edit makes an issue match it, once per issue, on the owner's credits", () =>
		run(Effect.gen(function* () {
			const loops = yield* Loops
			const issues = yield* Issues
			const credits = yield* Credits
			const spent = Effect.map(credits.credits, (c) => c.uses.filter((u) => u.feature === "loop"))
			const before = (yield* spent).length
			// "Ask for steps" starts on Web bugs
			const target = (yield* issues.list).find((i) => i.values["team"] === "web" && !(i.values["labels"] as ReadonlyArray<string>).includes("bug"))!
			const labels = target.values["labels"] as ReadonlyArray<string>
			expect((yield* loops.onIssue(target.id)).runs).toEqual([])
			yield* issues.update({ id: target.id, key: "priority", value: "low" })
			expect((yield* loops.onIssue(target.id)).runs).toEqual([])
			yield* issues.update({ id: target.id, key: "labels", value: [...labels, "bug"] })
			const after = yield* loops.onIssue(target.id)
			expect(after.runs.map(({ run, name }) => [name, run.cause, run.status, run.issue])).toEqual([["Ask for steps", `${target.id} matched`, "succeeded", target.id]])
			expect(after.watching.map((w) => w.name)).toEqual(["Ask for steps"])
			expect((yield* spent).length).toBe(before + 1)
			expect((yield* spent).at(-1)?.person).toBe("priya")
			// matching again doesn't start it again
			yield* issues.update({ id: target.id, key: "labels", value: labels })
			yield* issues.update({ id: target.id, key: "labels", value: [...labels, "bug"] })
			expect((yield* loops.onIssue(target.id)).runs).toHaveLength(1)
			// a new issue that matches starts it too; a paused loop starts nothing
			const fresh = yield* issues.create({ title: "Crash on save", values: { team: "web", labels: ["bug"] } })
			expect((yield* loops.onIssue(fresh.id)).runs).toHaveLength(1)
			yield* loops.change({ _tag: "Pause", id: "steps", paused: true })
			const quiet = yield* issues.create({ title: "Crash on load", values: { team: "web", labels: ["bug"] } })
			expect((yield* loops.onIssue(quiet.id)).runs).toEqual([])
		})))

	it("fails a run its owner's credits refuse, and says why", () =>
		run(Effect.gen(function* () {
			const loops = yield* Loops
			yield* (yield* Credits).change({ _tag: "Switch", feature: "loop", on: false })
			const ran = yield* loops.change({ _tag: "Run", id: "triage-sweep" })
			expect((yield* loops.state).runs.find((r) => r.id === ran)).toMatchObject({ status: "failed", note: "Loops is switched off. An admin turns it on under Settings, Credits." })
		})))
})
