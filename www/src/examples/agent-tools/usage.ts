import { BrowserHost } from "effect/ui/html"
import { Effect, Layer } from "effect"
import * as AgentConfirm from "../../../../src/agent/AgentConfirm.ts"
import * as AgentPage from "../../../../src/agent/AgentPage.ts"
import { SupportTicket } from "./ticket.ts"

// The browser entry: the page's three tools (page_snapshot, page_query, page_act), and the policy
// that asks a person before a consequential step. Nothing is allowed until the allow list names it.
// A routed app passes the same allow list to `AgentApp.platform`, which adds the router.
const allow = AgentPage.allowList({
	actions: [
		"SupportTicket.PickedStatus", // agents may change a ticket's status
		"Inbox", // and read the inbox, without acting on it
	],
})

const root = document.getElementById("app")!

BrowserHost.mount(SupportTicket, { agentId: "ticket-4821" }, root).pipe(
	Layer.provide(AgentPage.layer({ allow })),
	Layer.provide(AgentConfirm.layer()),
	Layer.launch,
	Effect.runFork,
)
