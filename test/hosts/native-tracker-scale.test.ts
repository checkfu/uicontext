import * as RouterStack from "effect/ui/RouterStack"
import { TestDevice } from "@effect/ui-native/testing"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, expect, it, vi } from "vitest"
import { viewOrder } from "../../src/templates/issue-tracker/components/scope.ts"
import { IssueTrackerNative } from "../../src/templates/issue-tracker/native/App.ts"
import { IssueTrackerRoute } from "../../src/templates/issue-tracker/routes.ts"
import { IssuesFixture } from "../../src/templates/issue-tracker/services/Issues.ts"
import { hugeIssues } from "../../src/templates/issue-tracker/services/seed.ts"
import { SampleLatency, sampleTimeAt } from "../../src/templates/shared/sample.ts"

// a view's order over all 10,000 issues, spied on to see when the list builds it
vi.mock("../../src/templates/issue-tracker/components/scope.ts", async (original) => {
	const actual = await original<typeof import("../../src/templates/issue-tracker/components/scope.ts")>()
	return { ...actual, viewOrder: vi.fn(actual.viewOrder) }
})

// The issue tracker on a phone with the huge sample: 10,000 issues. Picking rows doesn't filter,
// sort and group them all again.

const huge = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: IssueTrackerRoute }), Layer.succeed(SampleLatency, 0), Layer.succeed(IssuesFixture, "huge"))

describe("issue tracker on a phone at scale", () => {
	it("orders the 10,000 issues once, not again for each row picked", () =>
		Effect.gen(function* () {
			const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
			const rows = Locator.make("rows", (root) => Locator.elements(root).filter((n) => typeof n.props?.["testID"] === "string" && String(n.props["testID"]).startsWith("issue-row-")))
			yield* play.expect(rows).toExist()
			const ordered = vi.mocked(viewOrder).mock.calls.length
			const picked = Locator.elements(play.root.container).filter((n) => typeof n.props?.["testID"] === "string" && String(n.props["testID"]).startsWith("issue-row-")).slice(0, 3)
			for (const row of picked) yield* play.fire(Locator.testId(String(row.props["testID"])), "longPress", { x: 0, y: 0 })
			yield* play.expect(Locator.text("3 selected")).toExist()
			// each pick sorted all 10,000 again
			expect(vi.mocked(viewOrder).mock.calls.length).toBe(ordered)
		}).pipe(
			// the app's requirements read as any; the layer below provides them all
			(effect) => effect as Effect.Effect<void, unknown, Scope.Scope | Layer.Success<typeof huge>>,
			Effect.scoped,
			Effect.provide(huge),
			Effect.runPromise,
		))

	it("builds the 10,000 issues without parsing a date for each", () => {
		// Date.parse and toISOString on every date of every issue took 4 s on an Android phone before the list could show
		const parse = vi.spyOn(Date, "parse")
		try {
			const issues = hugeIssues(sampleTimeAt(Date.parse("2026-12-09T12:00:00.000Z")))
			expect(issues).toHaveLength(10_000)
			expect(issues.find((i) => i.id === "WEB-2010")?.values["created"]).toMatch(/^\d{4}-\d{2}-\d{2}$/u)
			expect(parse.mock.calls.length).toBeLessThan(5_000)
		} finally {
			parse.mockRestore()
		}
	})
})
