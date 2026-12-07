import type { ComboboxOption } from "../../../../src/Picker.ts"
import { color } from "../../../../src/tokens.stylex.ts"

// An issue's status, priority and assignee, as an issue tracker defines them.

export const statuses: ReadonlyArray<ComboboxOption> = [
	{ value: "backlog", label: "Backlog", glyph: { _tag: "Ring", color: color.muted, progress: 0, dashed: true, label: "Backlog" } },
	{ value: "todo", label: "Todo", glyph: { _tag: "Ring", color: color.muted, progress: 0, label: "Todo" } },
	{ value: "doing", label: "In progress", glyph: { _tag: "Ring", color: color.caution, progress: 0.5, label: "In progress" } },
	{ value: "review", label: "In review", glyph: { _tag: "Ring", color: color.info, progress: 0.75, label: "In review" } },
	{ value: "done", label: "Done", glyph: { _tag: "Ring", color: color.done, progress: 1, mark: "check", label: "Done" } },
	{ value: "canceled", label: "Canceled", glyph: { _tag: "Ring", color: color.muted, progress: 1, mark: "cross", label: "Canceled" } },
]

export const priorities: ReadonlyArray<ComboboxOption> = [
	{ value: "none", label: "No priority", glyph: { _tag: "Text", text: "–" } },
	{ value: "urgent", label: "Urgent", glyph: { _tag: "Bars", level: 3, alert: true, label: "Urgent" } },
	{ value: "high", label: "High", glyph: { _tag: "Bars", level: 3, label: "High" } },
	{ value: "medium", label: "Medium", glyph: { _tag: "Bars", level: 2, label: "Medium" } },
	{ value: "low", label: "Low", glyph: { _tag: "Bars", level: 1, label: "Low" } },
]

export const people: ReadonlyArray<ComboboxOption> = [
	{ value: "maya", label: "Maya Chen", glyph: { _tag: "Person", id: "maya", name: "Maya Chen", agent: false } },
	{ value: "omar", label: "Omar Haddad", glyph: { _tag: "Person", id: "omar", name: "Omar Haddad", agent: false } },
	{ value: "scout", label: "Scout (agent)", glyph: { _tag: "Person", id: "scout", name: "Scout", agent: true } },
]

export const unassigned: ComboboxOption = { value: "", label: "Unassigned", glyph: { _tag: "Text", text: "○" } }
