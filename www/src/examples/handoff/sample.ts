import type { HandoffApp, HandoffOffer } from "../../../../src/Handoff.ts"

export const offers: ReadonlyArray<HandoffOffer> = [
	{
		app: { id: "code", name: "Code" },
		state: "ok",
		agents: [
			{ id: "builder", name: "Builder", goodAt: "Fixes bugs and opens pull requests", coding: true },
			{ id: "reviewer", name: "Reviewer", goodAt: "Reviews a change and leaves comments", coding: true },
		],
	},
	{ app: { id: "support", name: "Support" }, state: "ok", agents: [{ id: "concierge", name: "Concierge", goodAt: "Writes to the customers who asked", coding: false }] },
	{ app: { id: "docs", name: "Docs" }, state: "unreachable", agents: [] },
]

export const notConnected: ReadonlyArray<HandoffApp> = [{ id: "chat", name: "Chat" }]
export const repositories = ["web", "api", "mobile"]
