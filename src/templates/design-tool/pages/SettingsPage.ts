import { Command, Router, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema } from "effect"
import { Appearance } from "../../../Appearance.ts"
import { AuditLog, filterAudit } from "../../../Audit.ts"
import { ClientGrants } from "../../../ClientGrants.ts"
import { ConnectorCatalog } from "../../../Connect.ts"
import { EventTriggers } from "../../../EventTriggers.ts"
import { TriggerRequest } from "../../../domain/EventTrigger.ts"
import { GrantRequest } from "../../../domain/ClientGrant.ts"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { only } from "../../../Emit.ts"
import { frame, PageBar } from "../../../AppFrame.ts"
import { Members } from "../../../Members.ts"
import { QueryView } from "../../../QueryView.ts"
import { SettingsBody, SettingsSection } from "../../../Settings.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { StatusBadge } from "../../../StatusBadge.ts"
import { Tabs } from "../../../Tabs.ts"
import { UsageLimit } from "../../../Usage.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { since } from "../../shared/clock.ts"
import { activityFilters, AdminChange, atLimit, CLIENT_URL, hookApps, pollSources, reachHint, heldOf, inviteRoles, isAdmin, isSettingsTab, roles, runTokens, runWords, SettingsChange, type SettingsTab, settingsTabs } from "../domain/Settings.ts"
import { AddTrigger, ChangeSettings, GetSettings, MakeGrant, ReloadSettings } from "../queries/Settings.ts"
import { DesignRoute, filesHref } from "../routes.ts"

// `/settings/:tab`: the team's people, its look, the outside apps its agents use, the AI clients
// that act for people and what they did, and what the design agent may spend this month. Each tab
// is a kit piece; this page passes their requests to the service and hands back how each settled.

const SettingsPageMessage = UiSchema.TaggedEnum({
	SelectedTab: { tab: Schema.String },
	Requested: { request: Schema.String, change: SettingsChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	RequestedGrant: { request: GrantRequest },
	Made: { client: Schema.String, token: Schema.String },
	DismissedToken: {},
	RequestedTrigger: { request: TriggerRequest },
	AddedTrigger: { label: Schema.String, secret: Schema.NullOr(Schema.String) },
	DismissedSecret: {},
	FilteredActivity: { selected: Schema.Record(Schema.String, Schema.String) },
	SearchedActivity: { query: Schema.String },
	ClickedRetry: {},
})

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.app },
	toolbar: { boxSizing: "border-box", width: "100%", maxWidth: 880, marginInline: "auto", paddingTop: { default: space.xl, "@container (max-width: 560px)": space.md },
		paddingInline: { default: space.xxl, "@container (max-width: 560px)": space.md } },
	tabs: { gap: 0 },
	panel: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	runs: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	run: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", columnGap: space.lg, rowGap: space.xxs, paddingBlock: space.md,
		borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	first: { borderTopWidth: 0 },
	what: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { margin: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	end: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: space.xxs, gridRow: "span 2" },
})

/** A change, answered once it settles. */
const changed = (request: string, change: SettingsChange, at: string) =>
	ChangeSettings.make({ change, at }).pipe(Command.match({
		onSuccess: () => SettingsPageMessage.Settled({ request }),
		onFailure: ({ reason }) => SettingsPageMessage.Refused({ request, reason }),
	}))

export const SettingsPage = Html.component({
	name: "DesignSettingsPage",
	props: Schema.Struct({ tab: Schema.String, now: Schema.String }),
	model: Schema.Struct({
		outcome: Schema.NullOr(Outcome), selected: Schema.Record(Schema.String, Schema.String), query: Schema.String,
		// the token of the grant just made, until Done: never kept anywhere else
		made: Schema.NullOr(Schema.Struct({ client: Schema.String, token: Schema.Redacted(Schema.String) })),
		// a new hook's secret, until Done
		secret: Schema.NullOr(Schema.Struct({ label: Schema.String, secret: Schema.Redacted(Schema.String) })),
	}),
	message: SettingsPageMessage,
	queries: { settings: { query: GetSettings, args: () => ({}) } },
	restore: () => ({ outcome: null, selected: {}, query: "", made: null, secret: null }),
}).make({
	init: () => ({ outcome: null, selected: {}, query: "", made: null, secret: null }),
	update: {
		SelectedTab: ($, { tab }) => $.evolve({ outcome: null }).run(Router.push(DesignRoute, tab === "members" ? DesignRoute.Settings() : DesignRoute.SettingsTab({ params: { tab } })).pipe(Command.asNoop)),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change, $.props.now)),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		RequestedGrant: ($, { request }) => $.evolve({ outcome: pending("make") }).run(MakeGrant.make({ request, at: $.props.now }).pipe(Command.match({
			onSuccess: ({ token }) => SettingsPageMessage.Made({ client: request.client, token }),
			onFailure: ({ reason }) => SettingsPageMessage.Refused({ request: "make", reason }),
		}))),
		Made: ($, { client, token }) => $.evolve({ outcome: null, made: { client, token: Redacted.make(token) } }),
		DismissedToken: ($) => $.evolve({ made: null }),
		RequestedTrigger: ($, { request }) => $.evolve({ outcome: pending("add") }).run(AddTrigger.make({ request, at: $.props.now }).pipe(Command.match({
			onSuccess: ({ secret }) => SettingsPageMessage.AddedTrigger({ label: request.label, secret }),
			onFailure: ({ reason }) => SettingsPageMessage.Refused({ request: "add", reason }),
		}))),
		AddedTrigger: ($, { label, secret }) => $.evolve({ outcome: null, secret: secret === null ? null : { label, secret: Redacted.make(secret) } }),
		DismissedSecret: ($) => $.evolve({ secret: null }),
		FilteredActivity: ($, { selected }) => $.evolve({ selected }),
		SearchedActivity: ($, { query }) => $.evolve({ query }),
		ClickedRetry: ($) => $.run(ReloadSettings.make()),
	},
	view: (h, model) => {
		const tab: SettingsTab = isSettingsTab(h.props.tab) ? h.props.tab : "members"
		const ask = (request: string, change: SettingsChange) => SettingsPageMessage.Requested({ request, change })
		const admin = (request: string, change: AdminChange) => ask(request, { _tag: "Admin", change })
		const connection = (id: string, connected: boolean) => ask(id, { _tag: "Connection", id, connected })
		const lead = settingsTabs.find((t) => t.value === tab)!.hint
		// every tab needs nothing the app doesn't provide
		const panel = (value: SettingsTab): View.Input<typeof SettingsPageMessage.Type, never> => QueryView(h, h.queries.settings, {
			label: "Loading settings",
			// the tab titles itself while its rows load, in the column they land in
			loading: () => SettingsBody(h, { title: settingsTabs.find((t) => t.value === value)!.label, lead, children: SkeletonList(h, { label: "Loading settings", shape: "rows", count: 5 }) }),
			copy: { Unreachable: "Couldn’t load settings." },
			retry: SettingsPageMessage.ClickedRetry(),
			ready: (w) => {
				const me = w.me
				const manager = isAdmin(w, me)
				const title = settingsTabs.find((t) => t.value === value)!.label
				const inner = () => { switch (value) {
					case "members": {
						const others = manager ? w.members.filter((m) => m.id !== me).map((m) => m.id) : []
						return (Members(h, {
							key: "members",
							props: {
								people: w.members, roles, me, editable: others, removable: others, suspendable: others, invitations: w.invitations,
								...(manager ? { invite: { roles: inviteRoles, note: "An invitation link works once, for 7 days." } } : { readOnly: "Only owners and admins can change who’s here." }),
								invitation: model.outcome?._tag === "Accepted" && model.outcome.request === "invite" ? Redacted.make("https://design.example.com/join/7Hq2-m4Lx") : null,
								outcome: model.outcome,
								removeNote: "Their files stay with the team.",
								agentId: "design-members",
							},
							onEmit: only({
								RequestedInvite: ({ email, role }) => admin("invite", { _tag: "Invite", email, role }),
								RequestedRole: ({ person, role }) => admin(person, { _tag: "Role", person, role }),
								RequestedRemove: ({ person }) => admin(person, { _tag: "Remove", person }),
								RequestedSuspend: ({ person }) => admin(person, { _tag: "Suspend", person, suspended: true }),
								RequestedRestore: ({ person }) => admin(person, { _tag: "Suspend", person, suspended: false }),
								RequestedResend: ({ invitation }) => admin(invitation, { _tag: "Resend", id: invitation }),
								RequestedRevoke: ({ invitation }) => admin(invitation, { _tag: "Revoke", id: invitation }),
							}),
						}))
					}
					case "appearance":
						return (Appearance(h, {
							key: "appearance",
							props: { workspace: w.appearance, personal: w.personal, outcome: model.outcome, ...(manager ? {} : { readOnly: "Only owners and admins can change this." }) },
							onEmit: {
								RequestedWorkspace: ({ appearance }) => admin("workspace", { _tag: "Appearance", appearance }),
								RequestedPersonal: ({ personal }) => admin("personal", { _tag: "PersonalAppearance", personal }),
							},
						}))
					case "apps":
						return (ConnectorCatalog(h, {
							key: value,
							props: { label: title, connectors: w.apps, layout: "row", agentId: `design-${value}` },
							onEmit: only({
								RequestedConnect: ({ id }) => connection(id, true),
								RequestedReconnect: ({ id }) => connection(id, true),
								RequestedDisconnect: ({ id }) => connection(id, false),
							}),
						}))
					case "clients":
						return (ClientGrants(h, {
							key: "grants",
							props: {
								grants: w.grants, now: h.props.now, appName: "Design", url: CLIENT_URL, made: model.made, reachHint,
								outcome: model.outcome !== null && (model.outcome.request === "make" || w.grants.some((g) => g.id === model.outcome!.request)) ? model.outcome : null,
							},
							onEmit: only({
								RequestedGrant: ({ request }) => SettingsPageMessage.RequestedGrant({ request }),
								RequestedRevoke: ({ id }) => ask(id, { _tag: "RevokeGrant", id }),
								RequestedDismiss: () => SettingsPageMessage.DismissedToken(),
							}),
						}))
					case "triggers":
						return (EventTriggers(h, {
							key: "triggers",
							props: {
								triggers: w.triggers, events: w.triggerEvents, apps: hookApps, sources: pollSources(w), now: h.props.now, made: model.secret,
								outcome: model.outcome !== null && (model.outcome.request === "add" || w.triggers.some((x) => x.id === model.outcome!.request)) ? model.outcome : null,
							},
							onEmit: only({
								RequestedTrigger: ({ request }) => SettingsPageMessage.RequestedTrigger({ request }),
								RequestedAction: ({ id, action }) => ask(id, { _tag: "Trigger", id, action }),
								RequestedDismiss: () => SettingsPageMessage.DismissedSecret(),
							}),
						}))
					case "activity": {
						const filters = activityFilters.map((f) => ({ ...f, options: [...f.options] }))
						return (AuditLog(h, {
							key: "activity",
							props: {
								label: "Activity", agentId: "design-activity", entries: filterAudit(w.activity, filters, model.selected, model.query),
								filters, selected: model.selected, query: model.query, search: { placeholder: "Search what clients did" },
								emptyTitle: "Nothing yet", emptyHint: "When an AI client reads or edits a file for you, it shows here.",
							},
							onEmit: only({
								RequestedFilters: ({ selected }) => SettingsPageMessage.FilteredActivity({ selected }),
								RequestedQuery: ({ query }) => SettingsPageMessage.SearchedActivity({ query }),
							}),
						}))
					}
					case "spend":
						return ([
							UsageLimit(h, {
								key: "limit",
								props: {
									label: "Agent tokens", scope: "Team", used: w.spend.used, limit: w.spend.limit, unit: "tokens", period: "this month", held: heldOf(w.spend),
									resets: "Resets Dec 1", atLimit, can: manager ? ["edit", "clear"] : [], step: 10_000, min: 0,
									note: "A run starts only if what it holds back fits under the limit.", agentId: "design-spend",
									...(model.outcome === null ? {} : { outcome: model.outcome }),
									...(manager ? {} : { request: { label: "Ask an admin for more" } }),
								},
								onEmit: only({
									RequestedLimit: ({ limit }) => ask("limit", { _tag: "Limit", limit }),
									RequestedClearLimit: () => ask("clear", { _tag: "Limit", limit: null }),
								}),
							}),
							SettingsSection(h, { title: "Recent runs", card: "padded", children: h.ul.attrs(sx(styles.runs)).children(
								w.spend.runs.map((run, i) => h.li.key(run.id).attrs(sx(styles.run, i === 0 && styles.first)).children(
									h.p.attrs(sx(styles.what)).children(run.what),
									h.div.attrs(sx(styles.end)).children(StatusBadge(h, runWords[run.status]), h.span.attrs(sx(styles.meta)).children(runTokens(run))),
									h.p.attrs(sx(styles.meta)).children(`${run.by} · ${since(run.at, h.props.now)}${run.reason === undefined ? "" : ` · ${run.reason}`}`),
								)),
							) }),
						])
				} }
				return SettingsBody(h, { title, lead, children: inner() })
			},
		})
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { trail: [{ label: "Files", href: filesHref() }, { label: "Settings" }], heading: false }),
			h.div.attrs(sx(styles.page)).children(Tabs(h, {
				label: "Settings",
				value: tab,
				items: settingsTabs.map((t) => ({ value: t.value, label: t.label })),
				onChange: (next) => SettingsPageMessage.SelectedTab({ tab: next }),
				panel,
				style: styles.tabs,
				toolbarStyle: styles.toolbar,
				panelStyle: styles.panel,
			})),
		)
	},
})
