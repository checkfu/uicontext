import type { WorkflowTemplate } from "./domain/Workflow.ts"

// Finding a template, for the browser's page and the phone's screen alike.

/** The category filter's value for every category. */
export const ALL = ""

/** Whether a template matches every word of the search, in the category picked. */
export const matchesTemplate = (query: string, category: string) => (t: WorkflowTemplate) => {
	const words = query.toLowerCase().split(/\s+/u).filter((w) => w !== "")
	const hay = `${t.title} ${t.description} ${t.apps.join(" ")} ${t.category}`.toLowerCase()
	return (category === ALL || t.category === category) && words.every((w) => hay.includes(w))
}
