import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { actionsOf, destinationsOf, parsePick } from "../../src/templates/issue-tracker/domain/Assist.ts"
import { Assist } from "../../src/templates/issue-tracker/services/Assist.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"
import { Credits } from "../../src/templates/issue-tracker/services/Credits.ts"
import { draftRoute } from "../../src/templates/issue-tracker/ai-menu.ts"
import { IssueTrackerRoute } from "../../src/templates/issue-tracker/routes.ts"

// The AI menu: the AI writes a draft the page reads as it fills in; nothing changes until the person
// confirms, and then their own write puts it where they picked, by the same rules a click goes through.

const run = <A, E>(effect: Effect.Effect<A, E, Assist | Issues | Credits | TestClock.TestClock>) =>
	effect.pipe(
		Effect.provide(Assist.sample.pipe(Layer.provideMerge(Layer.mergeAll(Issues.sample, Credits.sample)))),
		Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
		Effect.runPromise,
	)

describe("issue tracker: AI menu", () => {
	it("offers each page its own actions, and only its places", () => {
		expect(actionsOf("cycle")).toEqual(["spec", "risks", "scope_changes"])
		expect(destinationsOf("issue")).toEqual(["comment", "description"])
		expect(parsePick("issue", "translate:es")).toEqual({ action: "translate", language: "es" })
		expect(parsePick("inbox", "spec")).toBeNull()
		expect(parsePick("issue", "translate:xx")).toBeNull()
	})

	it("writes a draft as the page reads it, then posts it as the person's comment only on confirm", () =>
		run(Effect.gen(function* () {
			const assist = yield* Assist
			const issues = yield* Issues
			const before = (yield* issues.get("WEB-43")).threads.length
			const asked = yield* assist.ask({ entity: "issue", ref: "WEB-43", label: "", action: "spec", language: "" })
			expect(asked.status).toBe("writing")
			expect(yield* assist.drafts).toHaveLength(1)
			yield* TestClock.adjust("600 millis")
			const partial = yield* assist.draft(asked.id)
			expect(partial.status).toBe("writing")
			expect(partial.text.length).toBeGreaterThan(0)
			// a draft still being written can't be confirmed
			expect((yield* Effect.flip(assist.settle({ id: asked.id, destination: "comment", text: "x", health: null }))).reason).toMatch(/still writing/u)
			yield* TestClock.adjust("30 seconds")
			const done = yield* assist.draft(asked.id)
			expect(done.status).toBe("draft")
			expect(done.text).toContain("WEB-43")
			expect((yield* issues.get("WEB-43")).threads.length).toBe(before)
			// a place this page doesn't offer is refused
			expect((yield* Effect.flip(assist.settle({ id: asked.id, destination: "update", text: "x", health: null }))).reason).toMatch(/can’t go there/u)
			expect(yield* assist.settle({ id: asked.id, destination: "comment", text: "Ship it behind a flag.", health: null })).toBe("Posted as a comment on WEB-43.")
			const after = yield* issues.get("WEB-43")
			expect(after.threads.at(-1)?.comments[0]?.body).toBe("Ship it behind a flag.")
			expect(yield* assist.drafts).toHaveLength(0)
		})))

	it("reads a view's issues as it held them, and replaces a document's content on confirm", () =>
		run(Effect.gen(function* () {
			const assist = yield* Assist
			const issues = yield* Issues
			const view = yield* assist.ask({ entity: "view", ref: "urgent", label: "Urgent bugs", action: "summary", language: "", issues: ["WEB-43"] })
			yield* TestClock.adjust("30 seconds")
			const summary = yield* assist.draft(view.id)
			expect(summary.label).toBe("Urgent bugs")
			expect(summary.text).toContain("1 of 1 issue open")
			// a view by its name, never its id
			expect(summary.text).toContain("## Where the Urgent bugs view stands")
			const doc = (yield* issues.documents)[0]!
			const asked = yield* assist.ask({ entity: "document", ref: doc.id, label: "", action: "translate", language: "es" })
			yield* TestClock.adjust("30 seconds")
			expect(yield* assist.settle({ id: asked.id, destination: "content", text: "Hola", health: null })).toBe(`Replaced the content of ${doc.title}.`)
			expect((yield* issues.document(doc.id)).blocks.length).toBe(1)
		})))

	it("links each draft in My AI drafts back to its page", () => {
		expect(IssueTrackerRoute.print(draftRoute({ entity: "issue", ref: "WEB-43" }))).toBe("/issues/WEB-43")
		expect(IssueTrackerRoute.print(draftRoute({ entity: "team", ref: "web" }))).toBe("/teams/web")
		expect(IssueTrackerRoute.print(draftRoute({ entity: "inbox", ref: "kwame" }))).toBe("/inbox")
		expect(IssueTrackerRoute.print(IssueTrackerRoute.Drafts())).toBe("/ai-drafts")
	})

	it("keeps what was written when stopped, and throws a draft away without a change", () =>
		run(Effect.gen(function* () {
			const assist = yield* Assist
			const asked = yield* assist.ask({ entity: "issue", ref: "WEB-43", label: "", action: "next_steps", language: "" })
			yield* TestClock.adjust("700 millis")
			yield* assist.stop(asked.id)
			const stopped = yield* assist.draft(asked.id)
			yield* TestClock.adjust("30 seconds")
			const later = yield* assist.draft(asked.id)
			expect(stopped.status).toBe("draft")
			expect(later.text).toBe(stopped.text)
			yield* assist.discard(asked.id)
			expect(yield* assist.drafts).toHaveLength(0)
		})))

	it("writes what shipped in a release for customers, and saves it as the release's notes on confirm", () =>
		run(Effect.gen(function* () {
			const assist = yield* Assist
			const issues = yield* Issues
			expect(actionsOf("release")).toEqual(["customer_summary", "risks"])
			expect(destinationsOf("release")).toEqual(["notes", "document"])
			expect(IssueTrackerRoute.print(draftRoute({ entity: "release", ref: "web-2-5" }))).toBe("/releases/web-2-5")
			const asked = yield* assist.ask({ entity: "release", ref: "web-2-5", label: "", action: "customer_summary", language: "" })
			yield* TestClock.adjust("30 seconds")
			const done = yield* assist.draft(asked.id)
			expect(done.label).toBe("Web 2.5")
			expect(done.text).toContain("## What's new in Web 2.5")
			// nothing changes until the person confirms
			expect((yield* issues.releases).releases.find((r) => r.id === "web-2-5")?.notes.state).toBe("none")
			expect(yield* assist.settle({ id: asked.id, destination: "notes", text: "Faster checkout.", health: null })).toBe("Saved as the release notes of Web 2.5.")
			expect((yield* issues.releases).releases.find((r) => r.id === "web-2-5")?.notes).toEqual({ state: "draft", body: "Faster checkout." })
			// published notes stay as they are
			const late = yield* assist.ask({ entity: "release", ref: "web-2-3", label: "", action: "risks", language: "" })
			yield* TestClock.adjust("30 seconds")
			expect((yield* assist.draft(late.id)).text).toContain("## Risks for Web 2.3")
			expect((yield* Effect.flip(assist.settle({ id: late.id, destination: "notes", text: "x", health: null }))).reason).toMatch(/published/u)
		})))

	it("keeps the asker's thumb on a draft, and takes it back", () =>
		run(Effect.gen(function* () {
			const assist = yield* Assist
			const asked = yield* assist.ask({ entity: "team", ref: "web", label: "Web", action: "summary", language: "" })
			yield* TestClock.adjust("30 seconds")
			yield* assist.rate(asked.id, "down")
			expect((yield* assist.draft(asked.id)).rating).toBe("down")
			yield* assist.rate(asked.id, null)
			expect((yield* assist.draft(asked.id)).rating).toBeNull()
			const gone = yield* assist.rate("nope", "up").pipe(Effect.flip)
			expect(gone.reason).toMatch(/gone/u)
		})))
})
