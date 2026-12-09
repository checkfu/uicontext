import type { WorkflowTemplate } from "./domain/Workflow.ts"
import { formatTime } from "../../domain/Time.ts"

// Finding a template, for the browser's page and the phone's screen alike.

/** The category filter's value for every category. */
export const ALL = ""
/** The category filter's value for the templates this workspace saved. */
export const TEAM = "team"

/** Whether a template matches every word of the search, in the category picked. */
export const matchesTemplate = (query: string, category: string) => (t: WorkflowTemplate) => {
	const words = query.toLowerCase().split(/\s+/u).filter((w) => w !== "")
	const hay = `${t.title} ${t.description} ${t.apps.join(" ")} ${t.category}`.toLowerCase()
	return (category === ALL || (category === TEAM ? t.team !== undefined : t.category === category)) && words.every((w) => hay.includes(w))
}

/** Under a template's description: who saved a team template and when, or how widely a starter is used. */
export const templateMeta = (t: WorkflowTemplate, short: (n: number) => string, locale: string, timeZone?: string) =>
	t.team !== undefined
		? `Saved by ${t.team.author} · ${formatTime(t.team.at, { locale, ...(timeZone === undefined ? {} : { timeZone }) }, { month: "short", day: "numeric" })}`
		: `Used by ${short(t.uses)} teams`
