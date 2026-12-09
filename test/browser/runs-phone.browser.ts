import { afterEach, expect, it } from "vitest"
import { RunHistory } from "../../src/Runs.ts"
import { find, mount } from "./harness.ts"

// Run history on a phone: each run stacks into lines that fit the width, instead of a row that
// hides its time, cost and actions off to the side.

let dispose = async () => {}
afterEach(() => dispose())

it("fits every run's time and actions in a phone-width container", async () => {
	const mounted = mount(RunHistory, {
		label: "Runs",
		status: "ready",
		selected: null,
		timeZone: "UTC",
		runs: [
			{ id: "r1", title: "New lead to CRM", status: "failed", reason: "The CRM refused the request: rate limit exceeded.", startedAt: "2026-11-29T15:02:00Z", can: ["replay", "delete"] },
			{ id: "r2", title: "Weekly digest", status: "succeeded", startedAt: "2026-11-28T09:00:00Z", can: ["replay", "delete"] },
		],
	}, { width: 360 })
	dispose = mounted.dispose
	const replay = await find<HTMLButtonElement>(mounted.root, 'button[aria-label^="Replay: New lead"]')
	const table = mounted.root.querySelector("table")!
	expect(table.scrollWidth).toBeLessThanOrEqual(table.clientWidth + 1)
	const right = mounted.root.getBoundingClientRect().right
	expect(replay.getBoundingClientRect().right).toBeLessThanOrEqual(right)
	expect(mounted.root.querySelector("time")!.getBoundingClientRect().right).toBeLessThanOrEqual(right)
})

it("keeps a run's menu at the end of its status line when the menu is its only action", async () => {
	const mounted = mount(RunHistory, {
		label: "Runs",
		status: "ready",
		selected: null,
		timeZone: "UTC",
		runs: [{ id: "r2", title: "Weekly digest", status: "succeeded", startedAt: "2026-11-28T09:00:00Z", can: ["delete"] }],
	}, { width: 390 })
	dispose = mounted.dispose
	const more = await find<HTMLButtonElement>(mounted.root, 'button[aria-label^="More for Weekly digest"]')
	const time = mounted.root.querySelector("time")!.getBoundingClientRect()
	const menu = more.getBoundingClientRect()
	// on the time's line, past it at the end
	expect(menu.top).toBeLessThan(time.bottom)
	expect(menu.bottom).toBeGreaterThan(time.top)
	expect(menu.left).toBeGreaterThan(time.right)
})
