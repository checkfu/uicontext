import * as Native from "@effect/ui-native/Native"
import { Schema } from "effect"
import { Locator, Scene } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { checksProgress, issueActions, type PullRequestOverviewData, reviewerGroups } from "../src/PullRequestOverview.core.ts"
import { PullRequestOverview } from "../src/PullRequestOverview.ts"
import { PullRequestOverview as PullRequestOverviewNative } from "../src/native/PullRequestOverview.ts"
import { themeSource } from "../src/native/Theme.ts"
import { role } from "./hosts/native.ts"
import { serverHtml, textOf } from "./kit-harness.ts"

// One pull request's overview: reviewers by kind, how far the checks are, what can be done about the
// issue, and the page's words.

const pr: PullRequestOverviewData = {
	title: "Cache invoice totals", number: 512, author: "Sam Ortiz", head: "sam/cache", base: "main", state: "open", additions: 12, deletions: 3, issue: null,
	reviewers: [{ name: "Review agent", kind: "agent", state: "commented" }, { name: "Rosa", state: "requested" }, { name: "Lena", state: "approved" }],
	checks: [{ name: "Lint", status: "passed" }, { name: "Tests", status: "pending" }, { name: "Deploy", status: "skipped" }],
	sync: { state: "conflicts", files: 2 },
}

describe("pull request overview", () => {
	it("puts people before agents, each in the order asked", () => {
		const { people, agents } = reviewerGroups(pr.reviewers)
		expect(people.map((r) => r.name)).toEqual(["Rosa", "Lena"])
		expect(agents.map((r) => r.name)).toEqual(["Review agent"])
	})

	it("counts skipped checks as finished, and the whole runs while one does", () => {
		expect(checksProgress(pr.checks)).toEqual({ done: 2, total: 3, state: "pending" })
		expect(checksProgress([])).toEqual({ done: 0, total: 0, state: "none" })
	})

	it("links its number to the host and the issue to the tracker, when it knows where they are", async () => {
		const html = await serverHtml((h) => PullRequestOverview(h, { pullRequest: { ...pr, href: "https://host.example/pull/512", issue: { key: "FW-431", title: "Totals are slow", href: "https://tracker.example/FW-431" } } }))
		expect(html).toMatch(/<a [^>]*href="https:\/\/host\.example\/pull\/512"[^>]*>#512<\/a>/u)
		expect(html).toMatch(/<a [^>]*href="https:\/\/tracker\.example\/FW-431"[^>]*>Totals are slow<\/a>/u)
		expect(await serverHtml((h) => PullRequestOverview(h, { pullRequest: pr }))).not.toContain("<a ")
	})

	it("offers write and link with no issue, unlink with one, and nothing when the app has no issues", () => {
		const all = { link: true, write: true, unlink: true }
		expect(issueActions(null, all)).toEqual(["write", "link"])
		expect(issueActions(null, { ...all, write: false })).toEqual(["link"])
		expect(issueActions({ key: "FW-1", title: "x" }, all)).toEqual(["unlink"])
		expect(issueActions(undefined, all)).toEqual([])
	})

	it("says where it stands, who reviews it, and what blocks the merge", async () => {
		const text = textOf(await serverHtml((h) => PullRequestOverview(h, { pullRequest: pr })))
		expect(text).toContain("Cache invoice totals #512")
		expect(text).toContain("No linked issue")
		// the avatars' initials sit before each name
		expect(text).toMatch(/People .*Rosa Waiting .*Lena Approved Agents .*Review agent Commented/u)
		expect(text).toContain("Checks Running")
		expect(text).toContain("Conflicts in 2 files")
	})

	it("names the linked issue, and says nobody was asked when nobody was", async () => {
		const text = textOf(await serverHtml((h) => PullRequestOverview(h, { pullRequest: { ...pr, reviewers: [], issue: { key: "FW-431", title: "Totals are slow", state: "done" } } })))
		expect(text).toContain("Closes FW-431 Totals are slow Done")
		expect(text).toContain("People Not requested Agents Not requested")
	})
})

// On a phone: the state leads the byline, and the size is one element a screen reader hears in words.
const NativeOverview = Native.component({ name: "Overview", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => PullRequestOverviewNative(h, { pullRequest: { ...pr, additions: 28, deletions: 1 } }),
})

describe("pull request overview on native", () => {
	it("puts the state beside the author, with no card of its own, and reads the size in words", () => {
		const s = Scene.start(NativeOverview, {})
		s.expect(role("img", { name: "28 lines added, 1 removed" })).toExist()
		expect(Locator.textOf(s.root)).toMatch(/#512\s*Open\s*Sam Ortiz/u)
		expect(s.all(Locator.text("Status"))).toEqual([])
	})
})
