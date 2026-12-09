import { type ConnectedTool, connectedToolId, MAX_PICKED, toolChoice, toolSettingsOf } from "../../domain/AgentTools.ts"
import { appOf, type Connection } from "./domain/Apps.ts"

// The tools an agent step may use: every action and search of the member's connections, from the
// kit's rules (domain/AgentTools.ts). Searches only read; the rest change something and ask first.

/** Every tool the connections offer; an expired one's tools can't be used until it's signed in again. */
export const connectedTools = (connections: ReadonlyArray<Connection>): ReadonlyArray<ConnectedTool> =>
	connections.flatMap((c) => {
		const app = appOf(c.app)
		if (app === undefined || app.builtIn !== undefined) return []
		return app.events.filter((e) => e.kind !== "trigger").map((e) => ({
			id: connectedToolId(c.id, e.id), connection: c.id, tool: e.id,
			label: `${app.name}: ${e.label}`, description: c.label, effect: e.kind !== "search",
			...(c.status === "expired" ? { unavailable: "Sign in again" } : {}),
		}))
	})

/** The tools as choices for the step's list. */
export const toolChoices = (connections: ReadonlyArray<Connection>) => connectedTools(connections).map(toolChoice)

/**
 * The tools "Ask before" can add: those the step may use that only read, since the rest ask anyway.
 * With "Use my connected apps", every working one that reads.
 */
export const askChoices = (fields: Readonly<Record<string, string>>, connections: ReadonlyArray<Connection>) => {
	const settings = toolSettingsOf(fields)
	return connectedTools(connections)
		.filter((t) => !t.effect && t.unavailable === undefined && (settings.detect || settings.tools.includes(t.id)))
		.map((t) => ({ value: t.id, label: t.label, ...(t.description === undefined ? {} : { description: t.description }) }))
}

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9#]+/u).filter((w) => w.length > 3)

/**
 * The sample chooser: the tools whose app or action the task names, at most MAX_PICKED, with why.
 * A backend asks a model the same question, and keeps only ids from the list it was shown.
 */
export const pickTools = (task: string, tools: ReadonlyArray<ConnectedTool>) => {
	const asked = new Set(words(task))
	const named = (t: ConnectedTool) => words(t.label).filter((w) => asked.has(w) || asked.has(`${w}s`)).length
	const chosen = tools.filter((t) => t.unavailable === undefined && named(t) >= 2).slice(0, MAX_PICKED)
	return { ids: chosen.map((t) => t.id), why: chosen.length === 0 ? "The task names no app it needs." : `The task asks for ${chosen.map((t) => t.label.split(": ")[1]?.toLowerCase() ?? t.label).join(" and ")}.` }
}
