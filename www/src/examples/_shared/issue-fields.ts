import type { Property, Value } from "../../../../src/domain/Record.ts"

/** An issue's fields as a create dialog and a side panel pick them; `c` gives the status rings their colors. */
export const issueFields = (c: { readonly muted: string; readonly caution: string; readonly done: string }): ReadonlyArray<Property> => [
	{
		key: "status",
		label: "Status",
		kind: "select",
		options: [
			{ value: "backlog", label: "Backlog", glyph: { _tag: "Ring", color: c.muted, progress: 0, dashed: true, label: "Backlog" } },
			{ value: "todo", label: "Todo", glyph: { _tag: "Ring", color: c.muted, progress: 0, label: "Todo" } },
			{ value: "doing", label: "In progress", glyph: { _tag: "Ring", color: c.caution, progress: 0.5, label: "In progress" } },
			{ value: "done", label: "Done", glyph: { _tag: "Ring", color: c.done, progress: 1, mark: "check", label: "Done" } },
		],
	},
	{
		key: "priority",
		label: "Priority",
		kind: "select",
		empty: "No priority",
		options: [
			{ value: "urgent", label: "Urgent", glyph: { _tag: "Bars", level: 3, alert: true, label: "Urgent" } },
			{ value: "high", label: "High", glyph: { _tag: "Bars", level: 3, label: "High" } },
			{ value: "medium", label: "Medium", glyph: { _tag: "Bars", level: 2, label: "Medium" } },
			{ value: "low", label: "Low", glyph: { _tag: "Bars", level: 1, label: "Low" } },
		],
	},
	{
		key: "assignee",
		label: "Assignee",
		kind: "person",
		empty: "No assignee",
		options: [
			{ value: "ada", label: "Ada Okafor", glyph: { _tag: "Person", id: "ada", name: "Ada Okafor", agent: false } },
			{ value: "lin", label: "Lin Park", glyph: { _tag: "Person", id: "lin", name: "Lin Park", agent: false } },
			{ value: "scout", label: "Scout", glyph: { _tag: "Person", id: "scout", name: "Scout", agent: true } },
		],
	},
	{
		key: "labels",
		label: "Labels",
		kind: "multiSelect",
		options: [
			{ value: "bug", label: "Bug", tone: "red" },
			{ value: "perf", label: "Performance", tone: "orange" },
			{ value: "design", label: "Design", tone: "purple" },
		],
	},
	{ key: "due", label: "Due date", kind: "date" },
]

export const issueValues: Readonly<Record<string, Value>> = { status: "backlog", priority: null, assignee: null, labels: [], due: null }
