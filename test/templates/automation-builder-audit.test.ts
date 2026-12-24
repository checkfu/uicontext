import { layer } from "@effect/vitest"
import { Component, Router } from "effect/ui"
import { HtmlLocator, HtmlPlay, TestFiles } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { AuditEntry } from "../../src/domain/Audit.ts"
import { type AuditSearch, entriesPage, ENTRIES_PER_PAGE, everything, newestFirst } from "../../src/templates/automation-builder/domain/AuditLog.ts"
import { AuditPageNoDeps, ExportAudit } from "../../src/templates/automation-builder/pages/workspace/AuditPage.ts"
import { ListAudit } from "../../src/templates/automation-builder/queries/Workspace.ts"
import { WorkflowRoute } from "../../src/templates/automation-builder/routes.ts"
import { Workflows } from "../../src/templates/automation-builder/services/Workflows.ts"
import { launchWithFixture, SampleLatency, Unreachable } from "../../src/templates/shared/sample.ts"

// The audit log a page at a time, over the huge sample: what a page holds, and what the browser's
// page does with the pages.

beforeAll(() => launchWithFixture("huge"))
afterAll(() => launchWithFixture(null))

const fast = Layer.succeed(SampleLatency, 0)
const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) => Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(fast)))))

/** Every page of a search, from the first to the last. */
const walk = Effect.fnUntraced(function* (search: AuditSearch) {
	const workflows = yield* Workflows
	const pages = [yield* workflows.audit(search)]
	for (let next = pages[0]?.next; typeof next === "string"; next = pages.at(-1)?.next) pages.push(yield* workflows.audit(search, next))
	return pages
})
const idsOf = (entries: ReadonlyArray<AuditEntry>) => entries.map((e) => e.id)

describe("workflow builder: audit log pages", () => {
	it("reach every matching entry once, in the log's order", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const search = { who: "priya", kind: "workflow", query: "" }
			const pages = yield* walk(search)
			const all = yield* workflows.auditExport(search)
			expect(idsOf(pages.flatMap((p) => p.entries))).toEqual(idsOf(all))
			expect(new Set(idsOf(all)).size).toBe(all.length)
			expect(all.length).toBeGreaterThan(ENTRIES_PER_PAGE * 2)
			expect(pages.slice(0, -1).every((p) => p.entries.length === ENTRIES_PER_PAGE && p.total === all.length)).toBe(true)
		})))

	it("neither repeat nor skip an entry when one is added between them", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const before = yield* workflows.auditExport(everything)
			const first = yield* workflows.audit(everything)
			yield* workflows.pauseAll("Billing is down", "2027-01-01T00:00:00.000Z")
			const second = yield* workflows.audit(everything, first.next ?? undefined)
			expect(idsOf([...first.entries, ...second.entries])).toEqual(idsOf(before.slice(0, ENTRIES_PER_PAGE * 2)))
			expect((yield* workflows.audit(everything)).entries[0]?.action).toBe("Paused every workflow")
		})))

	it("part entries of the same moment by id, newest first", () => {
		const log = Array.from({ length: ENTRIES_PER_PAGE + 5 }, (_, i): AuditEntry => ({
			id: `audit-${String(i).padStart(2, "0")}`, at: "2026-11-30T14:00:00.000Z", actor: { id: "ada", name: "Ada", kind: "person" }, action: "Did", result: { status: "succeeded" },
		})).toSorted(newestFirst)
		const first = entriesPage(log, everything)
		expect(first.entries[0]?.id).toBe("audit-54")
		expect(idsOf(entriesPage(log, everything, first.next ?? undefined).entries)).toEqual(["audit-04", "audit-03", "audit-02", "audit-01", "audit-00"])
	})

	it("offer every person and kind whatever is chosen", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const all = yield* workflows.audit(everything)
			const none = yield* workflows.audit({ who: "priya", kind: "", query: "no such thing" })
			expect(none).toMatchObject({ entries: [], next: null, total: 0 })
			expect(none.filters).toEqual(all.filters)
		})))
})

/** The sample service, noting each page asked for, and unreachable while `down`. */
const backend = { asked: [] as Array<string>, down: false }
const watched = Layer.effect(Workflows, Effect.gen(function* () {
	const sample = yield* Workflows
	backend.asked = []
	backend.down = false
	const reach = <A>(read: Effect.Effect<A, Unreachable>) => Effect.suspend(() => (backend.down ? Effect.fail(new Unreachable()) : read))
	return Workflows.of({
		...sample,
		audit: (search, after) => {
			backend.asked.push(`${search.who}/${search.query}/${after === undefined ? "first" : "next"}`)
			return reach(sample.audit(search, after))
		},
		auditExport: (search) => reach(sample.auditExport(search)),
	})
})).pipe(Layer.provide(Workflows.sample))

const Page = AuditPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListAudit.layer, ExportAudit.layer).pipe(Layer.provide(watched))))
const rows = Locator.make("entries", (root) => Locator.elements(root).filter((n) => n.tag === "time"))
const older = HtmlLocator.role("button", { name: "Load older entries" })
const search = HtmlLocator.role("searchbox", { name: "Search" })

layer(Layer.mergeAll(TestFiles.layer, fast)
	.pipe(Layer.provideMerge(Router.memory({ routes: WorkflowRoute, url: "/audit" })))
	.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })("workflow builder: the audit page", (it) => {
	it.effect("draws each older page as it comes, with one press a page", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(Page, {})
			for (const count of [50, 100, 150, 200]) {
				yield* play.expect(rows).toHaveCount(count)
				yield* play.expect(Locator.text(`Showing ${count} of `, { exact: false })).toExist()
				yield* play.click(older)
			}
		}))

	it.effect("keeps the rows when older entries can't load, and loads them on the next press", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(Page, {})
			backend.down = true
			yield* play.click(older)
			yield* play.expect(HtmlLocator.role("alert")).toHaveText("Couldn’t load older entries. Try again.")
			yield* play.expect(rows).toHaveCount(50)
			backend.down = false
			yield* play.click(older)
			yield* play.expect(rows).toHaveCount(100)
			yield* play.expect(HtmlLocator.role("alert")).toBeAbsent()
		}))

	it.effect("starts a search from its first page, asks once for a burst of typing, and keeps the search box meanwhile", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(Page, {})
			yield* play.click(older)
			for (const typed of ["P", "Pr", "Priya"]) {
				yield* play.type(search, typed)
				yield* play.expect(search).toHaveValue(typed)
				yield* play.expect(rows).toHaveCount(100)
			}
			yield* TestClock.adjust("200 millis")
			yield* play.expect(rows).toHaveCount(50)
			expect(backend.asked).toEqual(["//first", "//next", "/Priya/first"])
		}))

	it.effect("exports every match, not only the loaded page, and says when it can't", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(Page, {})
			yield* play.type(search, "Priya")
			const save = HtmlLocator.role("button", { name: /^Export/u })
			backend.down = true
			yield* play.click(save)
			yield* play.expect(HtmlLocator.role("alert")).toHaveText("Couldn’t export the log. Try again.")
			backend.down = false
			yield* play.click(save)
			yield* play.expect(HtmlLocator.role("alert")).toBeAbsent()
			const [file] = yield* TestFiles.downloads
			const lines = (yield* Effect.promise(async () => (await file?.text()) ?? "")).trim().split("\r\n").slice(1)
			expect(lines.length).toBeGreaterThan(1000)
			expect(lines.every((line) => line.includes("Priya"))).toBe(true)
		}))
})
