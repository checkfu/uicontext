import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, it } from "vitest"
import { type PullRequestOverviewData, PullRequestOverview } from "../../src/native/PullRequestOverview.ts"
import type { PullRequestOverviewOptions } from "../../src/native/PullRequestOverview.ts"
import type { PullRequestOverviewOptions as WebOptions } from "../../src/PullRequestOverview.ts"
import type { DiffStatOptions } from "../../src/native/DiffStat.ts"
import type { DiffStatOptions as WebDiffStatOptions } from "../../src/DiffStat.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role, run } from "./native.ts"

parity<Accepts<Omit<PullRequestOverviewOptions<never>, "actions">, Omit<WebOptions<never>, "actions">>>(true)
// the size the overview shows takes the browser's options
parity<Accepts<DiffStatOptions, WebDiffStatOptions>>(true)

// A pull request's overview on a phone: reviewers by kind, the checks and branch, and the issue bar's
// Write one, Link issue and Unlink.

const press = { x: 0, y: 0 }

const pr: PullRequestOverviewData = {
	title: "Cache invoice totals", number: 512, author: "Sam Ortiz", head: "sam/cache", base: "main", state: "open",
	reviewers: [{ name: "Rosa", state: "requested" }, { name: "Review agent", kind: "agent", state: "commented" }],
	checks: [{ name: "Lint", status: "failed" }], sync: { state: "behind", commits: 3 },
}

const Overview = Native.component({
	name: "Overview",
	model: Schema.Struct({ issue: Schema.NullOr(Schema.String) }),
	message: UiSchema.TaggedEnum({ Linked: {}, Unlinked: {} }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ issue: null }),
	update: { Linked: ($) => $.evolve({ issue: "FW-431" }), Unlinked: ($) => $.evolve({ issue: null }) },
	view: (h, model) => h.view.children(PullRequestOverview(h, {
		pullRequest: { ...pr, issue: model.issue === null ? null : { key: model.issue, title: "Totals are slow" } },
		issues: [{ key: "FW-431", title: "Totals are slow" }], onLinkIssue: () => ({ _tag: "Linked" as const }), onWriteIssue: { _tag: "Linked" as const }, onUnlinkIssue: { _tag: "Unlinked" as const },
	})),
})

describe("pull request overview on native", () => {
	it("shows reviewers, checks and the branch, and links and unlinks an issue", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Overview, {})
			yield* play.expect(Locator.text("Rosa")).toExist()
			yield* play.expect(Locator.text("Review agent")).toExist()
			yield* play.expect(Locator.text("Failing")).toExist()
			yield* play.expect(Locator.text("Behind by 3 commits")).toExist()
			yield* play.expect(Locator.text("No linked issue")).toExist()
			yield* play.fire(role("button", { name: "Link issue" }), "press", press)
			yield* play.fire(Locator.text("FW-431 Totals are slow"), "press", press)
			yield* play.expect(Locator.text("FW-431")).toExist()
			yield* play.expect(role("button", { name: "Link issue" })).toBeAbsent()
			yield* play.fire(Locator.testId("unlink-issue"), "press", press)
			yield* play.expect(Locator.text("No linked issue")).toExist()
		})))
})
