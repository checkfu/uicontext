import { HtmlLocator } from "effect/ui/html/testing"
import { Locator, Play, Story, type TestHost } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { dayLabel as activityDay } from "../src/Activity.core.ts"
import { dayLabel as channelDay, channelDays } from "../src/Channel.core.ts"
import { groupByDate } from "../src/chat/ConversationList.core.ts"
import { groupByDay } from "../src/DateDivider.ts"
import { dayLabel as noticeDay } from "../src/blocks/saas/NotificationCenter.ts"
import { clearTime, StatusPicker, StatusPickerEvents } from "../src/Presence.ts"
import { TimeTracker } from "../src/TimeTracker.ts"
import { ScheduledPageNoDeps } from "../src/templates/work/pages/scheduled/ScheduledPage.ts"
import { reminderChoices, sendLaterChoices } from "../src/templates/team-chat/domain/Schedule.ts"
import { run, ssr, textOf } from "./kit-harness.ts"

vi.mock(import("../src/templates/shared/clock.ts"), async (original) => ({ ...await original(), timeZone: "America/New_York" }))

// Days as the reader counts them where the clocks change, and each day headed once however its
// entries arrive: a heading is its section's key, and two alike fail the view.

const newYork = "America/New_York"

afterEach(() => { vi.unstubAllEnvs() })

describe("days the clocks change", () => {
	it("clears a status at the end of the day or the week by the clock that night", () => {
		// Saturday noon in New York; the clocks go back on Sunday
		expect(clearTime("today", "2026-10-31T16:00:00.250Z", newYork)).toBe("2026-11-01T03:59:00.000Z")
		expect(clearTime("week", "2026-10-31T16:00:00.250Z", newYork)).toBe("2026-11-02T04:59:00.000Z")
		expect(clearTime("week", "2026-11-01T12:00:00Z", newYork)).toBe("2026-11-02T04:59:00.000Z")
	})

	it("pauses notifications until 9 the next morning", () => {
		Story.start(StatusPicker, { status: null, away: false, pausedUntil: null, now: "2026-10-31T16:00:00Z", timeZone: newYork })
			.send({ _tag: "ClickedPause", pause: "tomorrow" })
			.emitted(StatusPickerEvents.RequestedPause({ until: "2026-11-01T14:00:00.000Z" }))
	})

	it("names yesterday after a 23-hour day", () => {
		const now = "2027-03-15T04:30:00Z"
		for (const at of ["2027-03-14T16:00:00Z", "2027-03-13T16:00:00Z"]) {
			const want = at.startsWith("2027-03-14")
			expect(channelDay(at, now, { timeZone: newYork }) === "Yesterday").toBe(want)
			expect(activityDay(at, now, "en-US", newYork) === "Yesterday").toBe(want)
		}
	})

	it("names yesterday in the time tracker after a 23-hour day", async () => {
		const entry = { id: "1", description: "Review", project: null, start: "2027-03-14T16:00:00Z", end: "2027-03-14T17:00:00Z" }
		const html = await ssr(TimeTracker, { entries: [entry], projects: [], now: Date.parse("2027-03-15T04:30:00Z"), timeZone: newYork, locale: "en-US" })
		expect(textOf(html)).toContain("Yesterday")
	})

	it("lets a task be scheduled for this evening once it's tomorrow in UTC", () =>
		// opening the form writes nothing, so the page's writes go unprovided
		run(Effect.gen(function* () {
			const play = yield* Play.make(ScheduledPageNoDeps, { scheduled: [], now: "2026-12-04T01:00:00Z", sidebarId: "s" })
			yield* play.fire(HtmlLocator.role("button", { name: "New" }), "click")
			yield* play.fire(HtmlLocator.label("Repeats"), "change", { value: "once" })
			yield* play.expect(Locator.attr("min", "2026-12-03")).toExist()
		}) as Effect.Effect<void, unknown, TestHost.TestHost | Scope.Scope>))

	it("offers tomorrow morning from just after midnight on a 25-hour day", () => {
		vi.stubEnv("TZ", newYork)
		const now = "2026-11-01T04:30:00Z"
		expect(sendLaterChoices(now).find((c) => c.label.startsWith("Tomorrow"))?.id ?? sendLaterChoices(now)[1]?.id).toBe("2026-11-02T14:00:00.000Z")
		expect(reminderChoices(now).map((c) => c.id)).toContain("2026-11-02T14:00:00.000Z")
		expect(reminderChoices(now).map((c) => c.id)).not.toContain("2026-11-01T14:00:00.000Z")
	})
})

describe("each day once", () => {
	const times = ["2026-12-03T10:00:00Z", "2026-12-04T10:00:00Z", "2026-12-03T23:00:00Z"]
	it("puts an entry out of order in its own day", () => {
		expect(groupByDay(times, (at) => at, { now: "2026-12-04T12:00:00Z", timeZone: "UTC" }).map((d) => [d.key, d.items.length])).toEqual([["2026-12-03", 2], ["2026-12-04", 1]])
		const messages = times.map((at, i) => ({ id: String(i), actor: { id: "ada", name: "Ada", kind: "person" as const }, at, body: "Hi" }))
		expect(channelDays(messages, "2026-12-04T12:00:00Z", { timeZone: "UTC" }).map((d) => [d.label, d.messages.length])).toEqual([["Yesterday", 2], ["Today", 1]])
	})

	it("keeps conversations with no readable date under one heading", () => {
		const list = ["soon", "2026-12-04T10:00:00Z", "later"].map((updatedAt) => ({ updatedAt }))
		expect(groupByDate(list, "2026-12-04T12:00:00Z", "UTC").map((g) => g.label).toSorted()).toEqual(["Older", "Today"])
	})

	it("tells one year's day from another's in the notification list", () => {
		const day = (at: string) => noticeDay(at, "2026-12-20T12:00:00Z", { timeZone: "UTC", locale: "en-US" })
		expect([day("2026-12-04T10:00:00Z"), day("2025-12-04T10:00:00Z")]).toEqual(["December 4", "December 4, 2025"])
	})
})
