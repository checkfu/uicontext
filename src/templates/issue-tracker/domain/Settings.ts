import { Query } from "effect/ui"
import { Schema } from "effect"
import type { Value } from "../../../domain/Record.ts"
import { PersonalAppearance, WorkspaceAppearance } from "../../../domain/Appearance.ts"
import { ApiAccess, ApiKey } from "../../../domain/Saas.ts"
import { Member, PendingInvitation } from "../../../Members.core.ts"
import { Team } from "../../../domain/Team.ts"
import { NotifyChannel, NotifyGroup, NotifyValue } from "../../../NotificationMatrix.core.ts"
import type { NewIssue } from "./Issue.ts"
import { firstOf, stateOptions, type WorkflowState } from "../../../domain/Workflow.ts"
import { labelOptions, priorityOptions, teamOptions } from "./Issue.ts"
import { people } from "./Workspace.ts"
import { CycleSchedule } from "../../../domain/Cycle.ts"
import type { SettingItem } from "../../../SettingList.core.ts"
import type { SettingsGroup } from "../../../SettingsDialog.core.ts"

// The workspace's settings, for the browser's Settings page and the phone's Settings screen: who's
// here and who's invited, what each person hears about and where, the API keys, and turning a
// spreadsheet's rows into issues. Pure: the service keeps the values, the hosts draw them.

/** Where an issue goes when it reaches a status type: nowhere, or into the current or next cycle. */
export const CycleAutoAdd = /* @__PURE__ */ Schema.Literals(["none", "current", "next"])
export type CycleAutoAdd = typeof CycleAutoAdd.Type

/** A team's cycles: on or off, their schedule, and which issues join one on their own. */
export const TeamCycles = /* @__PURE__ */ Schema.Struct({
	enabled: Schema.Boolean,
	schedule: CycleSchedule,
	/** by status type: "started", "completed" */
	autoAdd: Schema.Record(Schema.String, CycleAutoAdd),
})
export type TeamCycles = typeof TeamCycles.Type

/** A team's cycles before anyone sets them up: off, two weeks from a Monday, two planned ahead. */
export const noCycles: TeamCycles = { enabled: false, schedule: { weeks: 2, cooldown: 0, start: "2026-11-23", ahead: 2 }, autoAdd: { started: "current", completed: "current" } }

export const teamCycles = (settings: Pick<WorkspaceSettings, "cycles">, team: string): TeamCycles => settings.cycles[team] ?? noCycles

const autoAddTypes = [
	{ id: "started", label: "Started issues", description: "An issue someone starts outside a cycle" },
	{ id: "completed", label: "Completed issues", description: "An issue done outside a cycle" },
] as const

const autoAddOptions = [
	{ value: "none", label: "Leave out" },
	{ value: "current", label: "Current cycle" },
	{ value: "next", label: "Next cycle" },
]

/** The on/off row for a team's cycles. */
export const cyclesSwitch = (cycles: TeamCycles, readOnly?: string): ReadonlyArray<SettingItem> => [
	{ id: "enabled", label: "Run cycles", description: "Plan this team's work in repeating stretches.", whenOff: "Turned off, no new cycles start; past ones keep their issues.", on: cycles.enabled, ...(readOnly === undefined ? {} : { readOnly }) },
]

/** A choice row per status type: where its issues go on their own. */
export const autoAddItems = (cycles: TeamCycles, readOnly?: string): ReadonlyArray<SettingItem> =>
	autoAddTypes.map((t) => ({ id: t.id, label: t.label, description: t.description, options: autoAddOptions, value: cycles.autoAdd[t.id] ?? "none", ...(readOnly === undefined ? {} : { readOnly }) }))

/** The cycles after an auto-add pick; unchanged for a value it doesn't know. */
export const withAutoAdd = (cycles: TeamCycles, id: string, value: string): TeamCycles =>
	Schema.is(CycleAutoAdd)(value) ? { ...cycles, autoAdd: { ...cycles.autoAdd, [id]: value } } : cycles

export const WorkspaceSettings = /* @__PURE__ */ Schema.Struct({
	members: Schema.Array(Member),
	invitations: Schema.Array(PendingInvitation),
	keys: Schema.Array(ApiKey),
	notify: Schema.Struct({ value: NotifyValue, cadence: Schema.Record(Schema.String, Schema.String) }),
	/** the workspace's theme, light or dark and density */
	appearance: WorkspaceAppearance,
	/** the signed-in person's own picks; an app keeps these on the device */
	personal: PersonalAppearance,
	/** the teams, who's in each, and which are archived */
	teams: Schema.Array(Team),
	/** each team's cycles, by team id; a team not listed runs none */
	cycles: Schema.Record(Schema.String, TeamCycles),
})
export type WorkspaceSettings = typeof WorkspaceSettings.Type

/** A change to the settings; a new key's value comes back once. */
export const SettingsChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Invite", { email: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Role", { person: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Remove", { person: Schema.String }),
	Schema.TaggedStruct("Suspend", { person: Schema.String, suspended: Schema.Boolean }),
	Schema.TaggedStruct("Resend", { id: Schema.String }),
	Schema.TaggedStruct("Revoke", { id: Schema.String }),
	Schema.TaggedStruct("CreateKey", { name: Schema.String, access: ApiAccess, expires: Schema.String }),
	Schema.TaggedStruct("RevokeKey", { id: Schema.String }),
	Schema.TaggedStruct("Notify", { value: NotifyValue, cadence: Schema.Record(Schema.String, Schema.String) }),
	Schema.TaggedStruct("Appearance", { appearance: WorkspaceAppearance }),
	Schema.TaggedStruct("PersonalAppearance", { personal: PersonalAppearance }),
	Schema.TaggedStruct("CreateTeam", { name: Schema.String }),
	Schema.TaggedStruct("RenameTeam", { team: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("ArchiveTeam", { team: Schema.String, archived: Schema.Boolean }),
	Schema.TaggedStruct("TeamMember", { team: Schema.String, person: Schema.String, member: Schema.Boolean }),
	Schema.TaggedStruct("TeamCycles", { team: Schema.String, cycles: TeamCycles }),
])
export type SettingsChange = typeof SettingsChange.Type

export const SettingsTag = Query.Tag("issue-tracker/settings")

export const roles = [
	{ value: "owner", label: "Owner", description: "Everything, including billing and deleting the workspace." },
	{ value: "admin", label: "Admin", description: "Manage members, teams, keys and imports." },
	{ value: "member", label: "Member", description: "Create and work issues, projects and cycles." },
	{ value: "guest", label: "Guest", description: "Only the teams they're added to." },
]

/** Roles a new person can be invited with; the first is the default. */
export const inviteRoles = ["member", "admin", "guest"]

/** Your own preferences, in their window over the app; the rest of the settings are the workspace's. */
export const preferencePages: ReadonlyArray<SettingsGroup> = [{
	pages: [
		{ value: "appearance", label: "Appearance", keywords: "theme light dark density compact" },
		{ value: "notifications", label: "Notifications", keywords: "email push inbox digest alerts" },
	],
}]

export const notifyChannels: ReadonlyArray<NotifyChannel> = [
	{ id: "inbox", name: "Inbox" },
	{ id: "email", name: "Email", cadences: ["Right away", "Hourly digest", "Daily digest"] },
	{ id: "push", name: "Push" },
	{ id: "chat", name: "Chat", unavailable: "Connect team chat in Integrations." },
]

export const notifyGroups: ReadonlyArray<NotifyGroup> = [
	{ name: "Issues", events: [
		{ id: "assigned", label: "Assigned to me", locked: { inbox: "Assigned work always shows there." } },
		{ id: "mentioned", label: "Mentioned", hint: "In a comment or a description" },
		{ id: "commented", label: "Comments on issues I subscribe to" },
		{ id: "status", label: "Status changes on issues I created" },
	] },
	{ name: "Planning", events: [
		{ id: "triage", label: "New issues in triage", hint: "For teams I'm in" },
		{ id: "project-update", label: "Project updates", hint: "On projects I'm a member of" },
		{ id: "cycle", label: "Cycle starts and ends" },
	] },
]

export const defaultNotify: WorkspaceSettings["notify"] = {
	value: {
		assigned: ["inbox", "email", "push"],
		mentioned: ["inbox", "email", "push"],
		commented: ["inbox"],
		status: ["inbox"],
		triage: ["inbox"],
		"project-update": ["inbox", "email"],
		cycle: [],
	},
	cadence: { email: "Hourly digest" },
}

// --- importing issues -------------------------------------------------------------------------------

/** The columns an issue takes from a spreadsheet, in the order they're matched. */
export const importFields = [
	{ key: "title", label: "Title", required: true, aliases: ["Summary", "Name", "Issue"] },
	{ key: "description", label: "Description", aliases: ["Body", "Details", "Notes"] },
	{ key: "status", label: "Status", aliases: ["State", "Workflow state"] },
	{ key: "priority", label: "Priority" },
	{ key: "assignee", label: "Assignee", aliases: ["Owner", "Assigned to"] },
	{ key: "labels", label: "Labels", aliases: ["Tags"] },
	{ key: "estimate", label: "Estimate", kind: "number" as const, aliases: ["Points", "Story points"] },
	{ key: "team", label: "Team" },
]

export const importSample = {
	name: "issues.csv",
	text: [
		"Title,Description,Status,Priority,Assignee,Labels,Estimate",
		"Checkout button overlaps the total on small screens,Seen on a 360px wide phone.,Todo,High,Noor Patel,\"Bug, Design\",2",
		"Export a view as CSV,,Backlog,Low,,Feature,3",
		"Cache the search index between deploys,Cold starts take 9 seconds.,In Progress,Urgent,Jonas Keller,Performance,5",
	].join("\n"),
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/gu, " ")

/** The option a spreadsheet's word names, by its label or its value, case and spacing aside. */
const optionOf = (options: ReadonlyArray<{ readonly value: string; readonly label: string }>, text: string): string | null => {
	const want = norm(text)
	if (want === "") return null
	return options.find((o) => norm(o.label) === want || norm(o.value) === want)?.value ?? null
}

/**
 * A spreadsheet row as a new issue in `team`: words it doesn't know (a status or a person the workspace
 * hasn't got) are left for triage rather than guessed. Status defaults to Triage, so imported work
 * is looked at before it's planned.
 */
export const importedIssue = (row: Readonly<Record<string, string>>, team: string, states: ReadonlyArray<WorkflowState>): NewIssue => {
	const at = (key: string) => row[key]?.trim() ?? ""
	const assignee = people.find((p) => norm(p.name) === norm(at("assignee")) || norm(p.id) === norm(at("assignee")))?.id ?? null
	const labels = at("labels").split(/[,;]/u).map((l) => optionOf(labelOptions, l)).filter((l): l is string => l !== null)
	const estimate = Number(at("estimate"))
	const values: Record<string, Value> = {
		team: optionOf(teamOptions, at("team")) ?? team,
		status: optionOf(stateOptions(states), at("status")) ?? firstOf(states, "triage")?.id ?? null,
		priority: optionOf(priorityOptions, at("priority")),
		assignee,
		labels: [...new Set(labels)],
		estimate: at("estimate") !== "" && Number.isFinite(estimate) && estimate > 0 ? estimate : null,
		source: "Import",
	}
	return { title: at("title"), values, ...(at("description") === "" ? {} : { description: at("description") }) }
}
