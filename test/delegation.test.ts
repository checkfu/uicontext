import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { DelegationMessage } from "../src/Delegation.core.ts"
import { Delegation, DelegationEvents, type DelegationProps, statusKey } from "../src/Delegation.ts"
import { renderHtml } from "./kitHarness.ts"

// A record handed to an agent: when each request may go, what the status line says, and the panel.

const props: DelegationProps = {
	id: "ENG-42",
	agent: { id: "scout", name: "Scout", kind: "agent" },
	session: null,
	can: ["delegate", "prompt", "stop"],
}
const running = { id: "s1", status: "running" as const, plan: [], steps: [] }

describe("Delegation", () => {
	it("hands over once while the first request travels, and not while a session runs", () => {
		const s = Story.start(Delegation, props)
		s.send(DelegationMessage.ClickedDelegate())
		s.emitted(DelegationEvents.RequestedDelegate({ request: "ENG-42:delegate:1" }))
		s.send(DelegationMessage.ClickedDelegate())
		expect(s.current.emitted).toEqual([])
		const busy = Story.start(Delegation, { ...props, session: running })
		busy.send(DelegationMessage.ClickedDelegate())
		expect(busy.current.emitted).toEqual([])
		const reader = Story.start(Delegation, { ...props, can: [] })
		reader.send(DelegationMessage.ClickedDelegate())
		expect(reader.current.emitted).toEqual([])
	})

	it("sends a trimmed message only while the agent works", () => {
		const s = Story.start(Delegation, { ...props, session: running })
		s.send(DelegationMessage.ChangedDraft({ draft: "  " }))
		s.send(DelegationMessage.SubmittedPrompt())
		expect(s.current.emitted).toEqual([])
		s.send(DelegationMessage.ChangedDraft({ draft: " Keep the old API " }))
		s.send(DelegationMessage.SubmittedPrompt())
		s.emitted(DelegationEvents.RequestedPrompt({ request: "ENG-42:prompt:1", body: "Keep the old API" }))
		expect(s.current.model.draft).toBe("")
		const ended = Story.start(Delegation, { ...props, session: { ...running, status: "succeeded" } })
		ended.send(DelegationMessage.ChangedDraft({ draft: "More" }))
		ended.send(DelegationMessage.SubmittedPrompt())
		expect(ended.current.emitted).toEqual([])
	})

	it("words the session's state", () => {
		expect(statusKey(null)).toBe("delegation.handItOver")
		expect(statusKey({ ...running, status: "queued" })).toBe("delegation.starting")
		expect(statusKey({ ...running, stale: true })).toBe("delegation.stale")
		expect(statusKey({ ...running, stopping: true })).toBe("delegation.stopping")
		expect(statusKey({ ...running, status: "waiting" })).toBe("delegation.waiting")
		expect(statusKey({ ...running, status: "failed" })).toBe("delegation.failed")
	})

	it("renders the plan, the steps and a field to steer the agent", async () => {
		const html = await renderHtml(Delegation, {
			...props,
			session: {
				...running,
				now: "Reading the checkout tests",
				plan: [{ id: "p1", label: "Reproduce the bug", status: "done" }],
				steps: [
					{ id: "t1", title: "Ran the checkout tests", status: "succeeded" },
					{ id: "t2", title: "Use the old API", status: "succeeded", fromPerson: true },
				],
			},
		})
		expect(html).toContain("Reading the checkout tests")
		expect(html).toContain("Reproduce the bug")
		expect(html).toContain("You: Use the old API")
		expect(html).toContain('aria-label="Message Scout"')
		expect(html).toContain(">Stop<")
		expect(html).not.toContain("Delegate to Scout")
	})
})
