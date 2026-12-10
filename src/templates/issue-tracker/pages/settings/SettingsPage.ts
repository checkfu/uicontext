import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { ApiKeys } from "../../../../blocks/saas/ApiKeys.ts"
import { Appearance } from "../../../../Appearance.ts"
import { mayChange, standingOfRole } from "../../../../domain/ChangePolicy.ts"
import { CsvImport } from "../../../../CsvImport.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Members } from "../../../../Members.ts"
import { Teams } from "../../../../Teams.ts"
import { NotificationMatrix } from "../../../../NotificationMatrix.ts"
import { QueryView } from "../../../../QueryView.ts"
import { Select } from "../../../../FormControls.ts"
import { SettingsBody, SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Tabs } from "../../../../Tabs.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { me, type NewIssue } from "../../domain/Issue.ts"
import { CycleSettings } from "../../components/CycleSettings.ts"
import { localeOf } from "../../../../Locale.ts"
import { sampleNow } from "../../../shared/clock.ts"
import { importedIssue, importFields, importSample, inviteRoles, notifyChannels, notifyGroups, roles, SettingsChange } from "../../domain/Settings.ts"
import { emptyWorkspace, teams, activeTeams } from "../../domain/Workspace.ts"
import { WorkflowStates } from "../../components/WorkflowStates.ts"
import { LabelSettings } from "../../components/LabelSettings.ts"
import { IssueTemplates } from "../../components/TeamRules.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { GetSettings } from "../../queries/Settings.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeLabels, ChangeSettings, ChangeTemplates, ChangeWorkflow, ImportIssues } from "../../writes.ts"

// `/settings/:tab`: who's in the workspace and who's invited, the workflow's states and templates, what each event tells you and where,
// how the workspace looks, the API keys, and bringing issues in from a spreadsheet. Each tab is a kit piece; this page wires
// their requests to the service and passes back how each one settled.

const Tab = Schema.Literals(["members", "teams", "cycles", "workflow", "labels", "templates", "notifications", "appearance", "keys", "import"])
type Tab = typeof Tab.Type

const SettingsPageMessage = UiSchema.TaggedEnum({
	SelectedTab: { tab: Schema.String },
	Requested: { request: Schema.String, change: SettingsChange },
	Settled: { request: Schema.String, secret: Schema.NullOr(Schema.Redacted(Schema.String)) },
	Refused: { request: Schema.String, reason: Schema.String },
	ForgotKey: {},
	PickedImportTeam: { team: Schema.String },
	PickedCyclesTeam: { team: Schema.String },
	RequestedImport: { rows: Schema.Array(Schema.Record(Schema.String, Schema.String)), skipped: Schema.Number },
	Imported: { count: Schema.Number, sent: Schema.Number },
	ClickedRetry: {},
})

const styles = stylex.create({
	body: { display: "grid", gap: space.lg, alignContent: "start", width: "100%", maxWidth: 880, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	team: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	refused: { margin: 0, fontSize: font.sm, color: color.danger },
})

export const SettingsPageNoDeps = Html.component({
	name: "TrackerSettingsPage",
	props: Schema.Struct({ tab: Schema.String }),
	model: Schema.Struct({
		outcome: Schema.NullOr(Outcome),
		/** the key just made, shown once; never kept in history */
		created: Schema.NullOr(Schema.Struct({ name: Schema.String, value: Schema.Redacted(Schema.String) })),
		draftKey: Schema.NullOr(Schema.String),
		importTeam: Schema.String,
		/** the team whose cycles the Cycles tab shows */
		cyclesTeam: Schema.String,
		/** what the last import filed */
		imported: Schema.NullOr(Schema.Struct({ count: Schema.Number, sent: Schema.Number })),
	}),
	message: SettingsPageMessage,
	queries: { settings: { query: GetSettings, args: () => ({}) }, workspace: { query: GetWorkspace, args: () => ({}) } },
	restore: (model) => ({ ...model, created: null, draftKey: null, outcome: null }),
}).make({
	init: () => ({ outcome: null, created: null, draftKey: null, importTeam: teams[0].id, cyclesTeam: teams[0].id, imported: null }),
	update: {
		SelectedTab: ($, { tab }) => $.run(Router.push(IssueTrackerRoute, tab === "members" ? IssueTrackerRoute.Settings() : IssueTrackerRoute.SettingsTab({ params: { tab } })).pipe(Command.asNoop)),
		Requested: ($, { request, change }) =>
			$.evolve({ outcome: pending(request), draftKey: change._tag === "CreateKey" ? change.name : $.model.draftKey }).run(changed(request, change)),
		Settled: ($, { request, secret }) => $.evolve({
			outcome: accepted(request),
			created: (c) => (secret === null ? c : { name: $.model.draftKey ?? "New key", value: secret }),
		}),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ForgotKey: ($) => $.evolve({ created: null }),
		PickedImportTeam: ($, { team }) => $.evolve({ importTeam: team }),
		PickedCyclesTeam: ($, { team }) => $.evolve({ cyclesTeam: team }),
		RequestedImport: ($, { rows }) => {
			const { states } = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace)
			const issues: ReadonlyArray<NewIssue> = rows.map((row) => importedIssue(row, $.model.importTeam, states))
			return $.evolve({ imported: null }).run(ImportIssues.make({ issues }).pipe(Command.map((count) => SettingsPageMessage.Imported({ count, sent: issues.length }))))
		},
		Imported: ($, { count, sent }) => $.evolve({ imported: { count, sent } }),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const tab: Tab = Schema.is(Tab)(h.props.tab) ? h.props.tab : "members"
		const ask = (request: string, change: SettingsChange) => SettingsPageMessage.Requested({ request, change })
		const panel = (value: Tab) => value === "workflow" ? WorkflowStates(h, { key: "workflow" })
			: value === "labels" ? LabelSettings(h, { key: "labels" })
			: value === "templates" ? IssueTemplates(h, { key: "templates" })
			: QueryView(h, h.queries.settings, {
			label: "Loading settings",
			fill: true,
			loading: () => SkeletonList(h, { label: "Loading settings", shape: "rows", count: 5 }),
			copy: { Unreachable: "Couldn’t load settings." },
			retry: SettingsPageMessage.ClickedRetry(),
			ready: (w) => {
				switch (value) {
					case "members": {
						const manager = mayChange("managers", standingOfRole(w.members.find((m) => m.id === me.id)?.role ?? "member"))
						const others = manager ? w.members.filter((m) => m.id !== me.id).map((m) => m.id) : []
						return SettingsBody(h, { title: "Members", headingLevel: 1, lead: `${w.members.length} people. Guests see only the teams they’re added to.`, children: Members(h, {
							key: "members",
							props: {
								people: w.members, roles, me: me.id, editable: others, removable: others, suspendable: others, invitations: w.invitations,
								...(manager ? { invite: { roles: inviteRoles, note: "An invitation link works once, for 7 days." } } : { readOnly: "Only owners and admins can change who’s here." }),
								invitation: model.outcome?._tag === "Accepted" && model.outcome.request === "invite" ? Redacted.make("https://northstar.example/join/4Kd9-x2Tq") : null,
								outcome: model.outcome,
								agentId: "issue-tracker-members",
							},
							onEmit: only({
								RequestedInvite: ({ email, role }) => ask("invite", { _tag: "Invite", email, role }),
								RequestedRole: ({ person, role }) => ask(person, { _tag: "Role", person, role }),
								RequestedRemove: ({ person }) => ask(person, { _tag: "Remove", person }),
								RequestedSuspend: ({ person }) => ask(person, { _tag: "Suspend", person, suspended: true }),
								RequestedRestore: ({ person }) => ask(person, { _tag: "Suspend", person, suspended: false }),
								RequestedResend: ({ invitation }) => ask(invitation, { _tag: "Resend", id: invitation }),
								RequestedRevoke: ({ invitation }) => ask(invitation, { _tag: "Revoke", id: invitation }),
							}),
						}) })
					}
					case "notifications": return SettingsBody(h, { title: "Notifications", headingLevel: 1, lead: "What you hear about, and where. Changes save as you make them.", children: NotificationMatrix(h, {
						key: "notify",
						props: { label: "Events by channel", channels: notifyChannels, groups: notifyGroups, value: w.notify.value, cadence: w.notify.cadence },
						onEmit: { RequestedChange: ({ value, cadence }) => ask("notify", { _tag: "Notify", value, cadence }) },
					}) })
					case "teams": {
						const manager = mayChange("managers", standingOfRole(w.members.find((m) => m.id === me.id)?.role ?? "member"))
						return SettingsBody(h, { title: "Teams", headingLevel: 1, lead: "Each team has its own issues, workflow and cycles.", children: Teams(h, {
							key: "teams",
							props: {
								teams: w.teams,
								people: w.members.filter((m) => m.gone === undefined).map((m) => ({ id: m.id, name: m.name, kind: m.kind, ...(m.image === undefined ? {} : { image: m.image }) })),
								outcome: model.outcome,
								agentId: "issue-tracker-teams",
								...(manager ? {} : { readOnly: "Only owners and admins manage teams." }),
							},
							onEmit: {
								RequestedCreate: ({ name }) => ask("create", { _tag: "CreateTeam", name }),
								RequestedRename: ({ team, name }) => ask(team, { _tag: "RenameTeam", team, name }),
								RequestedArchive: ({ team, archived }) => ask(team, { _tag: "ArchiveTeam", team, archived }),
								RequestedMember: ({ team, person, member }) => ask(team, { _tag: "TeamMember", team, person, member }),
							},
						}) })
					}
					case "cycles": {
						const manager = mayChange("managers", standingOfRole(w.members.find((m) => m.id === me.id)?.role ?? "member"))
						return CycleSettings(h, {
							settings: w, team: model.cyclesTeam, now: sampleNow, locale: localeOf(h, undefined),
							refusal: model.outcome?._tag === "Refused" && model.outcome.request.startsWith("cycles:") ? model.outcome.reason : null,
							...(manager ? {} : { readOnly: "Only owners and admins change a team's cycles." }),
							onTeam: (team) => SettingsPageMessage.PickedCyclesTeam({ team }),
							onChange: (team, cycles) => ask(`cycles:${team}`, { _tag: "TeamCycles", team, cycles }),
						})
					}
					case "appearance": {
						const admin = mayChange("managers", standingOfRole(w.members.find((m) => m.id === me.id)?.role ?? "member"))
						return SettingsBody(h, { title: "Appearance", headingLevel: 1, children: Appearance(h, {
							key: "appearance",
							props: { workspace: w.appearance, personal: w.personal, outcome: model.outcome, ...(admin ? {} : { readOnly: "Only owners and admins can change this." }) },
							onEmit: {
								RequestedWorkspace: ({ appearance }) => ask("workspace", { _tag: "Appearance", appearance }),
								RequestedPersonal: ({ personal }) => ask("personal", { _tag: "PersonalAppearance", personal }),
							},
						}) })
					}
					case "keys": return ApiKeys(h, {
						props: { headingLevel: 1, keys: w.keys, created: model.created, outcome: model.outcome },
						onEmit: {
							RequestedCreate: ({ name, access, expires }) => ask("create", { _tag: "CreateKey", name, access, expires }),
							RequestedRevoke: ({ id }) => ask(`revoke:${id}`, { _tag: "RevokeKey", id }),
							RequestedForgetCreated: () => SettingsPageMessage.ForgotKey(),
						},
					})
					case "import": return SettingsBody(h, { title: "Import issues", headingLevel: 1, lead: "Bring issues in from a spreadsheet. They land in Triage unless a row says otherwise.", children: [
						SettingsSection(h, {
							title: "Into team",
							aside: h.label.attrs(sx(styles.team)).children(
								Select(h, { size: "sm" }).attrs({ "aria-label": "Team" }).value(model.importTeam)
									.on("change", ({ value }) => SettingsPageMessage.PickedImportTeam({ team: value }))
									.children(activeTeams(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)).map((t) => h.option.key(t.id).attrs({ value: t.id }).children(t.name))),
							),
							card: false,
							children: [
								// the piece says what it sent; this says only what the service turned away
								model.imported !== null && model.imported.count < model.imported.sent && h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(
									`${model.imported.sent - model.imported.count} of ${model.imported.sent} couldn’t be filed.`),
								CsvImport(h, {
									key: "import",
									props: { noun: "issue", fields: importFields, sample: importSample, id: "issue-import" },
									onEmit: { RequestedImport: ({ rows, skipped }) => SettingsPageMessage.RequestedImport({ rows, skipped }) },
								}),
							],
						}),
					] })
				}
			},
		})
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Settings" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(Tabs(h, {
				label: "Settings",
				value: tab,
				items: [{ value: "members", label: "Members" }, { value: "teams", label: "Teams" }, { value: "cycles", label: "Cycles" }, { value: "workflow", label: "Workflow" }, { value: "labels", label: "Labels" }, { value: "templates", label: "Templates" }, { value: "notifications", label: "Notifications" }, { value: "appearance", label: "Appearance" }, { value: "keys", label: "API keys" }, { value: "import", label: "Import" }],
				onChange: (tab) => SettingsPageMessage.SelectedTab({ tab }),
				panel,
			}))),
		)
	},
})

/** A change, answering its request once settled; a new key's value comes back with it. */
const changed = (request: string, change: SettingsChange) =>
	ChangeSettings.make({ change }).pipe(
		Command.match({
			onSuccess: (secret) => SettingsPageMessage.Settled({ request, secret }),
			onFailure: ({ reason }) => SettingsPageMessage.Refused({ request, reason }),
		}),
	)

export const SettingsPage = SettingsPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ChangeSettings.layer, ImportIssues.layer, GetWorkspace.layer, ListIssues.layer, ChangeWorkflow.layer, ChangeLabels.layer, ChangeTemplates.layer).pipe(Layer.provide(IssuesLive))))
