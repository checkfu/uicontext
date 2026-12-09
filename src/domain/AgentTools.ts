// What an AI agent step may use as tools, with no host. Each tool is an action of one of the member's
// working connections. The step either names the tools it may use, or takes every tool of the
// connected apps; with "Pick the tools it needs", a model reads the task and chooses at most
// MAX_PICKED of those, or none. Tools that only read run at once; any tool that changes something
// asks a person first, whichever way it was given, and picking never lifts that. A tool that only
// reads asks too when the step lists it under "Ask before". An agent stops after its most turns.

/** A connected app's tool as an agent step sees it. */
export interface ConnectedTool {
	/** `connected:<connection>:<tool>`, its id in a step's list */
	readonly id: string
	readonly connection: string
	readonly tool: string
	/** "Team Chat · Northwind workspace: Send channel message" */
	readonly label: string
	readonly description?: string | undefined
	/** it changes something: it asks first */
	readonly effect: boolean
	/** why it can't be used now: "Sign in again" */
	readonly unavailable?: string | undefined
}

const PREFIX = "connected:"

export const connectedToolId = (connection: string, tool: string) => `${PREFIX}${connection}:${tool}`

/** The connection and tool a `connected:` id names; undefined for any other id. */
export const parseConnectedToolId = (id: string): { readonly connection: string; readonly tool: string } | undefined => {
	if (!id.startsWith(PREFIX)) return undefined
	const rest = id.slice(PREFIX.length)
	const at = rest.indexOf(":")
	return at <= 0 || at === rest.length - 1 ? undefined : { connection: rest.slice(0, at), tool: rest.slice(at + 1) }
}

/** `a, b` as a list. */
export const listOf = (value: string | undefined): ReadonlyArray<string> => (value ?? "").split(",").map((v) => v.trim()).filter((v) => v !== "")

/** The most tools an agent that picks its own is given. */
export const MAX_PICKED = 8

/** How a step gives its agent tools. */
export interface AgentToolSettings {
	/** every tool of the member's working connected apps */
	readonly detect: boolean
	/** with `detect`: a model chooses the few the task needs */
	readonly pick: boolean
	/** the tools named by hand, by id */
	readonly tools: ReadonlyArray<string>
	/** tools that only read but must still ask */
	readonly approve: ReadonlyArray<string>
}

export const toolSettingsOf = (fields: Readonly<Record<string, string>>): AgentToolSettings => ({
	detect: fields["detect"] === "true",
	pick: fields["detect"] === "true" && fields["pick"] === "true",
	tools: listOf(fields["tools"]),
	approve: listOf(fields["approve"]),
})

/** The turns an agent takes when the step doesn't say, and the most it may. */
export const DEFAULT_TURNS = 6
export const MAX_TURNS = 12

/** What's wrong with a step's most turns, or undefined; empty means DEFAULT_TURNS. */
export const turnsProblem = (value: string | undefined) => {
	const text = (value ?? "").trim()
	if (text === "") return undefined
	const n = Number(text)
	return Number.isInteger(n) && n >= 1 && n <= MAX_TURNS ? undefined : `Use a whole number from 1 to ${MAX_TURNS}.`
}

/** The turns an agent takes: the step's, or DEFAULT_TURNS when it's empty or wrong. */
export const turnsOf = (value: string | undefined) => (value !== undefined && value.trim() !== "" && turnsProblem(value) === undefined ? Number(value) : DEFAULT_TURNS)

export interface AgentToolPlan {
	/** every tool the agent is given, each once, in order */
	readonly allowed: ReadonlyArray<string>
	/** the ones a person must allow each call */
	readonly asks: ReadonlyArray<string>
}

/**
 * Which tools an agent gets and which of them ask. `available` is what the member's connections offer
 * now; a tool named by hand is given only while it's among them. A step that picks gets only the ids
 * `picked` names, and only from `available`, at most MAX_PICKED.
 */
export const planAgentTools = (settings: AgentToolSettings, available: ReadonlyArray<ConnectedTool>, picked: ReadonlyArray<string> = []): AgentToolPlan => {
	const usable = available.filter((t) => t.unavailable === undefined)
	const known = new Map(usable.map((t) => [t.id, t]))
	const given = !settings.detect ? settings.tools.filter((id) => known.has(id))
		: settings.pick ? usable.filter((t) => picked.includes(t.id)).slice(0, MAX_PICKED).map((t) => t.id)
		: usable.map((t) => t.id)
	const allowed = [...new Set(given)]
	return { allowed, asks: allowed.filter((id) => known.get(id)?.effect === true || settings.approve.includes(id)) }
}

/** A tool as a choice in a list: what it does and whether it asks. */
export const toolChoice = (tool: ConnectedTool) => ({
	value: tool.id,
	label: tool.label,
	description: [tool.description, tool.unavailable ?? (tool.effect ? "Changes things, so it asks first" : "Only reads")].filter((p) => p !== undefined && p !== "").join(" · "),
	...(tool.unavailable === undefined ? {} : { disabled: tool.unavailable }),
})
