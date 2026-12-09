import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { AgentStudio } from "../../../src/templates/agent-studio/App.ts"
import { workspaceRoute } from "../../../src/templates/agent-studio/routes.ts"
import { BotsTemplate } from "../../../src/templates/bot-console/App.ts"
import { BotsRoute } from "../../../src/templates/bot-console/routes.ts"
import { SampleLatency } from "../../../src/templates/shared/sample.ts"
import { TeamAssistant } from "../../../src/templates/team-assistant/App.ts"
import { TeamChat } from "../../../src/templates/team-chat/App.ts"
import { ChatFixture, ChatKeeps } from "../../../src/templates/team-chat/services/Chat.ts"
import { WorkTemplate } from "../../../src/templates/work/App.ts"
import { WorkRoute } from "../../../src/templates/work/routes.ts"
import { mount, until } from "../harness.ts"

// A conversation with more unread than fits opens on the first unread message, whole and clear of
// the sticky date; otherwise it opens flush at the bottom, the last message right above the composer.

let dispose = async () => {}
afterEach(() => dispose())

const latency = Layer.succeed(SampleLatency, 0)
const chat = Layer.mergeAll(latency, Layer.succeed(ChatFixture, "sample"), Layer.succeed(ChatKeeps, false))
const threads = [
	{ name: "Team chat #general, a short window", opens: "unread", open: () => mount(TeamChat, {}, { width: 1280, height: 520, layer: chat }) },
	{ name: "Team chat #general", opens: "bottom", open: () => mount(TeamChat, {}, { width: 1280, height: 800, layer: chat }) },
	{ name: "Team assistant #triage", opens: "bottom", open: () => mount(TeamAssistant, {}, { width: 1280, height: 800, layer: latency }) },
	{ name: "Work, an unread task", opens: "unread", open: () => mount(WorkTemplate, { route: WorkRoute.Task({ params: { task: "november-invoices" } }) }, { width: 1280, height: 640, layer: latency }) },
	{ name: "Agent studio, a workspace that needs you", opens: "bottom", open: () => mount(AgentStudio, { route: workspaceRoute("audit-export") }, { width: 1280, height: 720, layer: latency }) },
	{ name: "Bots, a bot waiting for an OK", opens: "bottom", open: () => mount(BotsTemplate, { route: BotsRoute.Bot({ params: { bot: "pip" } }) }, { width: 1280, height: 820, layer: latency }) },
	{ name: "Bots, an unread report", opens: "bottom", open: () => mount(BotsTemplate, { route: BotsRoute.Bot({ params: { bot: "sol" } }) }, { width: 1280, height: 820, layer: latency }) },
] as const

describe("a conversation opens where the reader left off", () => {
	it.each(threads)("$name", async ({ open, opens }) => {
		const mounted = open()
		dispose = mounted.dispose
		let viewport: HTMLElement | undefined
		await until(() => {
			viewport = [...mounted.root.querySelectorAll<HTMLElement>('[role="region"]')].find((r) => r.querySelector("[data-anchor]") !== null)
			return viewport !== undefined && viewport.clientHeight > 0
		}, "the conversation")
		// let fonts and late rows settle
		await new Promise((resolve) => setTimeout(resolve, 300))
		const v = viewport!
		const remaining = v.scrollHeight - v.clientHeight - v.scrollTop
		if (opens === "bottom") {
			expect(remaining).toBeLessThanOrEqual(1)
			return
		}
		expect(remaining).toBeGreaterThan(1)
		// the first row in view starts whole, below the sticky date
		const top = v.getBoundingClientRect().top + (Number.parseFloat(getComputedStyle(v).scrollPaddingTop) || 0)
		const first = [...v.querySelectorAll("[data-anchor]")].map((row) => row.getBoundingClientRect()).find((row) => row.bottom > top + 1)!
		expect(first.top).toBeGreaterThanOrEqual(top - 1)
	})
})
