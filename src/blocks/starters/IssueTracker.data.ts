import type { Item, Property } from "../../kit/Property.ts"

export const people = [
	{ value: "maya", label: "Maya Chen", glyph: { _tag: "Person", id: "maya", name: "Maya Chen", agent: false } },
	{ value: "elliot", label: "Elliot James", glyph: { _tag: "Person", id: "elliot", name: "Elliot James", agent: false } },
	{ value: "noor", label: "Noor Patel", glyph: { _tag: "Person", id: "noor", name: "Noor Patel", agent: false } },
] as const

export const issueProperties: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [
		{ value: "started", label: "In progress", glyph: { _tag: "Ring", progress: .5, color: "#f59e0b", label: "In progress" } },
		{ value: "planned", label: "Planned", glyph: { _tag: "Ring", progress: 0, color: "#a1a1aa", label: "Planned" } },
		{ value: "done", label: "Done", glyph: { _tag: "Ring", progress: 1, color: "#6366f1", mark: "check", label: "Done" } },
	] },
	{ key: "priority", label: "Priority", kind: "select", options: [
		{ value: "high", label: "High", glyph: { _tag: "Bars", level: 3, label: "High" } },
		{ value: "normal", label: "Normal", glyph: { _tag: "Bars", level: 2, label: "Normal" } },
		{ value: "low", label: "Low", glyph: { _tag: "Bars", level: 1, label: "Low" } },
	] },
	{ key: "label", label: "Label", kind: "select", options: [
		{ value: "bug", label: "Bug", tone: "red" }, { value: "product", label: "Product", tone: "blue" }, { value: "infra", label: "Infrastructure", tone: "gray" },
	] },
	{ key: "assignee", label: "Assignee", kind: "person", options: people },
]

const issues = [
	["42", "Recover drafts after a tab closes", "started", "high", "bug", "maya"],
	["39", "Add reminders to saved views", "started", "normal", "product", "noor"],
	["35", "Retry deliveries after rate limits", "started", "high", "infra", "elliot"],
	["34", "Audit keyboard support for the command menu", "planned", "normal", "product", "maya"],
	["32", "Allow exports to keep the current filters", "planned", "normal", "product", "noor"],
	["28", "Group workspace events by day", "planned", "low", "product", "elliot"],
	["27", "Restore focus after changing a status", "done", "normal", "bug", "maya"],
	["21", "Move scheduled jobs to the shared queue", "done", "normal", "infra", "noor"],
] as const

export const initialIssues: ReadonlyArray<Item> = issues.map(([id, title, status, priority, label, assignee]) => ({
	id, prefix: `ENG-${id}`, title, values: { status, priority, label, assignee },
}))

export const issueNotes: Readonly<Record<string, string>> = {
	"42": "Keep the latest draft available when a tab closes unexpectedly. Restore it the next time the same record opens and let people discard it if they want to start over.",
	"39": "Let workspace members receive a reminder for a saved view without recreating its filters.",
	"35": "Retry the delivery using the receiver’s backoff window. Record the final outcome in run history.",
}
