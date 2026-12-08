import { Schema } from "effect"
import { SlaLength } from "../../../domain/Sla.ts"

// A team's rules beside its workflow: how long each priority gives before an issue is late (its SLA),
// and the templates a new issue can start from. Both are workspace data the backend serves, kept
// per team: Platform can promise a day on urgent work while Mobile promises three.

/** Priority to SLA length. A priority missing here has no SLA. */
export const SlaRules = /* @__PURE__ */ Schema.Record(Schema.String, SlaLength)
export type SlaRules = typeof SlaRules.Type

/** Each team's SLA rules, by team id. A team missing here has none. */
export const TeamSlaRules = /* @__PURE__ */ Schema.Record(Schema.String, SlaRules)
export type TeamSlaRules = typeof TeamSlaRules.Type

/** The rules an issue in `team` runs on. */
export const slaRulesOf = (rules: TeamSlaRules, team: unknown): SlaRules => (typeof team === "string" ? rules[team] : undefined) ?? {}

export const defaultSlaRules: TeamSlaRules = {
	web: { urgent: { amount: 24, unit: "hours" }, high: { amount: 3, unit: "businessDays" } },
	plat: { urgent: { amount: 24, unit: "hours" }, high: { amount: 2, unit: "days" } },
	mob: { urgent: { amount: 24, unit: "hours" }, high: { amount: 5, unit: "businessDays" } },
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

/** The fields a template can set beside its words. null leaves a field to the writer. */
const templateFields = {
	/** the team that offers it; null offers it to every team */
	team: Schema.NullOr(Schema.String),
	/** a workflow state's id */
	status: Schema.NullOr(Schema.String),
	priority: Schema.NullOr(Schema.String),
	/** a person's id */
	assignee: Schema.NullOr(Schema.String),
	/** points, as the estimate field's choice: "3" */
	estimate: Schema.NullOr(Schema.String),
	labels: Schema.Array(Schema.String),
}

/** What a new issue starts with. An empty title leaves the title to the writer. */
export const IssueTemplate = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	title: Schema.String,
	/** Markdown */
	description: Schema.String,
	...templateFields,
})
export type IssueTemplate = typeof IssueTemplate.Type

/** The templates a new issue in `team` can start from: the team's own, then everyone's. */
export const templatesFor = (templates: ReadonlyArray<IssueTemplate>, team: unknown): ReadonlyArray<IssueTemplate> =>
	[...templates.filter((t) => t.team !== null && t.team === team), ...templates.filter((t) => t.team === null)]

export const defaultTemplates: ReadonlyArray<IssueTemplate> = [
	{
		id: "bug", name: "Bug report", title: "", team: null, status: null, priority: "high", assignee: null, estimate: null, labels: ["bug"],
		description: "**What happened**\n\n\n**What you expected**\n\n\n**Steps to reproduce**\n1. ",
	},
	{
		id: "feature", name: "Feature request", title: "", team: null, status: "backlog", priority: null, assignee: null, estimate: null, labels: ["feature"],
		description: "**The problem**\n\n\n**Who has it**\n\n\n**What done looks like**\n",
	},
	{
		id: "incident", name: "Incident follow-up", title: "Follow-up: ", team: "plat", status: "todo", priority: "urgent", assignee: "noor", estimate: "2", labels: ["bug", "customer"],
		description: "**Incident**\n\n\n**What we change so it can't happen again**\n",
	},
]

/** A change to the templates: save one (a new one has no id yet), or remove one. */
export const TemplateChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Save", { id: Schema.NullOr(Schema.String), name: Schema.String, title: Schema.String, description: Schema.String, ...templateFields }),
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
	// names are unique where they're offered together: in a team, and everyone's beside it
	const twin = templates.find((t) => t.id !== change.id && t.name.trim().toLowerCase() === name.toLowerCase() && (t.team === null || change.team === null || t.team === change.team))
	if (twin !== undefined) return { problem: `There's already a template called ${twin.name}.` }
	const { _tag, id: _, ...fields } = change
	const saved: IssueTemplate = { ...fields, id: change.id ?? id, name }
	if (change.id === null) return { templates: [...templates, saved] }
	if (!templates.some((t) => t.id === change.id)) return { problem: "That template no longer exists." }
	return { templates: templates.map((t) => (t.id === change.id ? saved : t)) }
}
