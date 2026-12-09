import { type Block, fromMarkdown } from "../../../Blocks.ts"
import { rowFromTemplate, type RowTemplate } from "../../../domain/RowTemplate.ts"

// Page templates: a starting set of blocks for the pages a team writes again and again. An empty
// page offers them under its title; picking one fills the page, and the title too when it has none.

export interface PageTemplate {
	readonly id: string
	readonly label: string
	readonly icon: string
	readonly description: string
	readonly markdown: string
}

export const pageTemplates: ReadonlyArray<PageTemplate> = [
	{ id: "meeting", label: "Meeting notes", icon: "🗓️", description: "Agenda, notes and action items", markdown: [
		"## Agenda", "- ", "## Notes", "", "## Action items", "- [ ] ",
	].join("\n") },
	{ id: "spec", label: "Product spec", icon: "📝", description: "Problem, goals, plan and open questions", markdown: [
		"> [!NOTE]", "> Who this is for, and when you need comments by.", "## Problem", "", "## Goals", "- ", "## Non-goals", "- ", "## Plan", "", "## Open questions", "- [ ] ",
	].join("\n") },
	{ id: "postmortem", label: "Postmortem", icon: "🧯", description: "What happened, why, and what changes", markdown: [
		"## Summary", "", "## Impact", "- Who was affected:", "- For how long:", "## Timeline", "1. ", "## Root cause", "", "## What went well", "- ", "## Action items", "- [ ] ",
	].join("\n") },
	{ id: "how-to", label: "How-to guide", icon: "🧭", description: "Steps someone can follow alone", markdown: [
		"Who this is for and what they’ll have at the end.", "## Before you start", "- ", "## Steps", "1. ", "## If something goes wrong", "",
	].join("\n") },
	{ id: "decision", label: "Decision record", icon: "⚖️", description: "Context, options and what was decided", markdown: [
		"## Context", "", "## Options", "1. ", "## Decision", "", "## Consequences", "- ",
	].join("\n") },
]

/** A template's blocks for a page, with ids made from the page's so they stay unique and pure. */
export const templateBlocks = (template: PageTemplate, page: string): ReadonlyArray<Block> => {
	let n = 0
	return fromMarkdown(template.markdown, () => `${page}-t${++n}`)
}

/** A row's page from one of its database's row templates: the body's blocks, ids made from the row's. */
export const rowTemplateBlocks = (template: RowTemplate, row: string): ReadonlyArray<Block> => {
	const { body } = rowFromTemplate(template, "")
	let n = 0
	return body === "" ? [] : fromMarkdown(body, () => `${row}-b${++n}`)
}
