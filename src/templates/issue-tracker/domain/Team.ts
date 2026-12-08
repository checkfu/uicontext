import { Schema } from "effect"
import { SlaLength } from "../../../domain/Sla.ts"

// A team's rules beside its workflow: how long each priority gives before an issue is late (its SLA),
// and the templates a new issue can start from. Both are workspace data the backend serves.

/** Priority to SLA length. A priority missing here has no SLA. */
export const SlaRules = /* @__PURE__ */ Schema.Record(Schema.String, SlaLength)
export type SlaRules = typeof SlaRules.Type

export const defaultSlaRules: SlaRules = {
	urgent: { amount: 24, unit: "hours" },
	high: { amount: 3, unit: "businessDays" },
}

/** The lengths a rule can take. */
export const slaPresets: ReadonlyArray<{ readonly value: string; readonly label: string; readonly length: SlaLength }> = [
	{ value: "4h", label: "4 hours", length: { amount: 4, unit: "hours" } },
	{ value: "24h", label: "24 hours", length: { amount: 24, unit: "hours" } },
	{ value: "2d", label: "2 days", length: { amount: 2, unit: "days" } },
	{ value: "3bd", label: "3 business days", length: { amount: 3, unit: "businessDays" } },
	{ value: "5bd", label: "5 business days", length: { amount: 5, unit: "businessDays" } },
	{ value: "14d", label: "2 weeks", length: { amount: 14, unit: "days" } },
	{ value: "30d", label: "30 days", length: { amount: 30, unit: "days" } },
]

const units = { hours: ["hour", "hours"], days: ["day", "days"], businessDays: ["business day", "business days"] } as const

/** "24 hours", "3 business days"; "No SLA" for none. */
export const slaLabel = (length: SlaLength | undefined) => {
	if (length === undefined) return "No SLA"
	const preset = slaPresets.find((p) => p.length.amount === length.amount && p.length.unit === length.unit)
	return preset?.label ?? `${length.amount} ${units[length.unit][length.amount === 1 ? 0 : 1]}`
}

/** The preset a length matches, if any. */
export const presetOf = (length: SlaLength | undefined) =>
	length === undefined ? undefined : slaPresets.find((p) => p.length.amount === length.amount && p.length.unit === length.unit)?.value

// --- templates --------------------------------------------------------------------------------------

/** What a new issue starts with. An empty title leaves the title to the writer. */
export const IssueTemplate = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	title: Schema.String,
	/** Markdown */
	description: Schema.String,
	priority: Schema.NullOr(Schema.String),
	labels: Schema.Array(Schema.String),
})
export type IssueTemplate = typeof IssueTemplate.Type

export const defaultTemplates: ReadonlyArray<IssueTemplate> = [
	{
		id: "bug", name: "Bug report", title: "", priority: "high", labels: ["bug"],
		description: "**What happened**\n\n\n**What you expected**\n\n\n**Steps to reproduce**\n1. ",
	},
	{
		id: "feature", name: "Feature request", title: "", priority: null, labels: ["feature"],
		description: "**The problem**\n\n\n**Who has it**\n\n\n**What done looks like**\n",
	},
	{
		id: "incident", name: "Incident follow-up", title: "Follow-up: ", priority: "urgent", labels: ["bug", "customer"],
		description: "**Incident**\n\n\n**What we change so it can't happen again**\n",
	},
]

/** A change to the templates: save one (a new one has no id yet), or remove one. */
export const TemplateChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Save", { id: Schema.NullOr(Schema.String), name: Schema.String, title: Schema.String, description: Schema.String, priority: Schema.NullOr(Schema.String), labels: Schema.Array(Schema.String) }),
	Schema.TaggedStruct("Remove", { id: Schema.String }),
])
export type TemplateChange = typeof TemplateChange.Type

/** The templates after `change`, or why it can't be. `id` names a new template. */
export const changeTemplates = (templates: ReadonlyArray<IssueTemplate>, change: TemplateChange, id: string):
	{ readonly templates: ReadonlyArray<IssueTemplate> } | { readonly problem: string } => {
	if (change._tag === "Remove") {
		return templates.some((t) => t.id === change.id) ? { templates: templates.filter((t) => t.id !== change.id) } : { problem: "That template no longer exists." }
	}
	const name = change.name.trim()
	if (name === "") return { problem: "Name the template." }
	if (name.length > 40) return { problem: "Keep the name under 40 characters." }
	const twin = templates.find((t) => t.id !== change.id && t.name.trim().toLowerCase() === name.toLowerCase())
	if (twin !== undefined) return { problem: `There's already a template called ${twin.name}.` }
	const saved: IssueTemplate = { id: change.id ?? id, name, title: change.title, description: change.description, priority: change.priority, labels: change.labels }
	if (change.id === null) return { templates: [...templates, saved] }
	if (!templates.some((t) => t.id === change.id)) return { problem: "That template no longer exists." }
	return { templates: templates.map((t) => (t.id === change.id ? saved : t)) }
}
