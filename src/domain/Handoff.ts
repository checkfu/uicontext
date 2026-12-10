import { Schema } from "effect"

// Handing a record to an agent in another of the person's apps: a coding agent that opens a pull
// request, a support bot that answers a customer. Each connected app offers its agents; one that
// can't be reached right now says so, and apps not connected yet are named so the person can connect
// them. A coding agent works in a repository, on a branch off a base; any other agent gets the
// record and what the person tells it.

export const HandoffApp = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String })
export type HandoffApp = typeof HandoffApp.Type

export const HandoffAgent = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** what it's good at, in a few words: "Fixes bugs and opens pull requests" */
	goodAt: Schema.String,
	/** works in a repository and opens pull requests */
	coding: Schema.Boolean,
})
export type HandoffAgent = typeof HandoffAgent.Type

/** What one connected app offers: its agents, or that it didn't answer just now. */
export const HandoffOffer = /* @__PURE__ */ Schema.Struct({
	app: HandoffApp,
	state: Schema.Literals(["ok", "unreachable"]),
	agents: Schema.Array(HandoffAgent),
})
export type HandoffOffer = typeof HandoffOffer.Type

/** The hand-off as asked: the agent, and for a coding agent where it works. Empty strings are "the agent chooses". */
export const HandoffAsk = /* @__PURE__ */ Schema.Struct({
	app: Schema.String,
	agent: Schema.String,
	repository: Schema.String,
	branch: Schema.String,
	base: Schema.String,
	instructions: Schema.String,
})
export type HandoffAsk = typeof HandoffAsk.Type

/** The agent an offer value names: `app/agent`. */
export const agentValue = (app: string, agent: string) => `${app}/${agent}`
export const findAgent = (offers: ReadonlyArray<HandoffOffer>, value: string | null) => {
	for (const offer of offers) {
		if (offer.state !== "ok") continue
		const agent = offer.agents.find((a) => agentValue(offer.app.id, a.id) === value)
		if (agent !== undefined) return { app: offer.app, agent }
	}
	return undefined
}

/** Why the hand-off can't go yet, or null: no agent picked, or nothing to tell an agent that isn't a coding agent. */
export const handoffProblem = (offers: ReadonlyArray<HandoffOffer>, picked: string | null, instructions: string): "pick" | "instructions" | null => {
	const found = findAgent(offers, picked)
	if (found === undefined) return "pick"
	return !found.agent.coding && instructions.trim() === "" ? "instructions" : null
}
