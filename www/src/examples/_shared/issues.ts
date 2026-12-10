import type { Item, Property } from "../../../../src/Property.ts"
import { color } from "../../../../src/tokens.stylex.ts"

// One set of issues for every record view: the list, the board, the data grid, the form and the
// detail all take the same `records` and `fields` (and a `view`), so switching views is switching
// components.

export const people = [
	{ value: "ada", label: "Ada Lovelace", glyph: { _tag: "Person" as const, id: "ada", name: "Ada Lovelace", agent: false } },
	{ value: "grace", label: "Grace Hopper", glyph: { _tag: "Person" as const, id: "grace", name: "Grace Hopper", agent: false } },
	{ value: "alan", label: "Alan Turing", glyph: { _tag: "Person" as const, id: "alan", name: "Alan Turing", agent: false } },
	{ value: "scout", label: "Scout", glyph: { _tag: "Person" as const, id: "scout", name: "Scout", agent: true } },
]

// a relation's options are the records it can link to, with their titles
export const customers = [
	{ value: "northwind", label: "Northwind Freight" },
	{ value: "halcyon", label: "Halcyon Health" },
	{ value: "bluebird", label: "Bluebird Credit Union" },
]

export const issueFields: ReadonlyArray<Property> = [
	{
		key: "status",
		label: "Status",
		kind: "select",
		options: [
			{ value: "todo", label: "Todo", glyph: { _tag: "Ring", color: color.muted, progress: 0, label: "Todo" } },
			{ value: "doing", label: "In Progress", glyph: { _tag: "Ring", color: color.caution, progress: 0.5, label: "In Progress" } },
			{ value: "review", label: "In Review", glyph: { _tag: "Ring", color: color.success, progress: 0.75, label: "In Review" } },
			{ value: "done", label: "Done", glyph: { _tag: "Ring", color: color.done, progress: 1, mark: "check", label: "Done" } },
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
	{ key: "assignee", label: "Assignee", kind: "person", empty: "No assignee", options: people },
	{
		key: "labels",
		label: "Labels",
		kind: "multiSelect",
		options: [
			{ value: "bug", label: "Bug", glyph: { _tag: "Swatch", color: color.danger } },
			{ value: "feature", label: "Feature", glyph: { _tag: "Swatch", color: color.info } },
			{ value: "design", label: "Design", glyph: { _tag: "Swatch", color: color.agent } },
		],
	},
	{ key: "estimate", label: "Estimate", kind: "number", empty: "No estimate", description: "In points" },
	{ key: "due", label: "Due", kind: "date" },
	{
		key: "customer",
		label: "Customer",
		kind: "relation",
		relation: { target: "Companies", multiple: false },
		options: customers,
		empty: "No customer",
	},
	{ key: "impact", label: "Impact", kind: "rating", max: 3, description: "How much it matters to the customer" },
]

const issue = (n: number, title: string, values: Item["values"], extra: Partial<Item> = {}): Item => ({
	id: `eng-${n}`,
	prefix: `ENG-${n}`,
	title,
	values,
	...extra,
})

export const issues: ReadonlyArray<Item> = [
	issue(142, "Sign-in link expires before the email arrives", { status: "doing", priority: "urgent", assignee: "ada", labels: ["bug"], estimate: 3, due: "2026-12-04", customer: ["northwind"], impact: 3 }),
	issue(139, "Keyboard shortcuts for triage", { status: "todo", priority: "high", assignee: "grace", labels: ["feature"], estimate: 5, due: "2026-12-11", customer: [], impact: 2 }),
	issue(137, "Export drops the last row of a filtered view", { status: "review", priority: "high", assignee: "alan", labels: ["bug"], estimate: 2, due: "2026-12-03", customer: ["halcyon"], impact: 3 }),
	issue(135, "Draft release notes for 2.4", { status: "doing", priority: "medium", assignee: "scout", labels: [], estimate: 1, due: "2026-12-06", customer: [], impact: null }, { busy: "Scout is writing" }),
	issue(131, "Empty states for saved views", { status: "todo", priority: "medium", assignee: "ada", labels: ["design"], estimate: 3, due: null, customer: [], impact: 1 }),
	issue(128, "Notifications arrive twice on mobile", { status: "todo", priority: "low", assignee: null, labels: ["bug"], estimate: null, due: null, customer: ["bluebird"], impact: 2 }),
	issue(126, "Bulk move issues between teams", { status: "review", priority: "medium", assignee: "grace", labels: ["feature"], estimate: 8, due: "2026-12-09", customer: ["northwind"], impact: 2 }),
	issue(121, "Webhook retries with backoff", { status: "done", priority: "high", assignee: "alan", labels: ["feature"], estimate: 5, due: "2026-11-27", customer: ["halcyon"], impact: 1 }),
	issue(118, "Dark mode contrast on badges", { status: "done", priority: "low", assignee: "ada", labels: ["design"], estimate: 1, due: "2026-11-24", customer: [], impact: 1 }),
	issue(144, "Invoice PDF cuts off long company names", { status: "todo", priority: "urgent", assignee: "grace", labels: ["bug"], estimate: 2, due: "2026-12-02", customer: ["bluebird"], impact: 3 }, { attention: true, note: "Reported by three customers this week" }),
	issue(140, "SAML sign-in for the admin console", { status: "doing", priority: "high", assignee: "alan", labels: ["feature"], estimate: 8, due: "2026-12-18", customer: ["halcyon"], impact: 3 }),
	issue(133, "Triage suggestions for new bug reports", { status: "review", priority: "medium", assignee: "scout", labels: ["feature"], estimate: 3, due: "2026-12-10", customer: [], impact: 2 }),
]

/** Single keys that open a field's picker on the focused (or every selected) issue. */
export const issueShortcuts = [
	{ key: "s", field: "status", label: "Status" },
	{ key: "p", field: "priority", label: "Priority" },
	{ key: "a", field: "assignee", label: "Assignee" },
]

/**
 * What a right click on an issue opens after its fields' choices: the app's own entries. A pick asks
 * for `RequestedAction` with the entry's value.
 */
export const issueMenu = {
	entries: [
		{ _tag: "Item" as const, value: "archive", label: "Put away" },
		{ _tag: "Separator" as const },
		{ _tag: "Item" as const, value: "trash", label: "Move to trash", tone: "danger" as const, shortcut: "shift+delete" },
	],
}

/** The issue fields, with labels that take a new one typed into their picker. */
export const issueFieldsWithNewLabels: ReadonlyArray<Property> = issueFields.map((f) => (f.key === "labels" ? { ...f, create: "New label" } : f))

/**
 * Adds a choice named in a picker to its field and gives it to the records it was asked for: one
 * more in a field that holds several, the value itself in one that holds one.
 */
export const addChoice = (
	fields: ReadonlyArray<Property>,
	records: ReadonlyArray<Item>,
	{ key, label, items }: { readonly key: string; readonly label: string; readonly items: ReadonlyArray<string> },
) => {
	const field = fields.find((f) => f.key === key)
	const value = label.toLowerCase().replace(/\s+/gu, "-")
	if (field === undefined) return { fields, records }
	return {
		fields: fields.map((f) => (f === field ? { ...f, options: [...(f.options ?? []), { value, label }] } : f)),
		records: records.map((r) => {
			if (!items.includes(r.id)) return r
			const held = r.values[key]
			return applyEdit(r, key, field.kind === "multiSelect" ? [...(Array.isArray(held) ? held : []), value] : value)
		}),
	}
}

/** Applies an accepted edit to a record: the title, or one of its values. */
export const applyEdit = (record: Item, key: string, value: Item["values"][string]): Item =>
	key === "title" ? { ...record, title: String(value) } : { ...record, values: { ...record.values, [key]: value } }
