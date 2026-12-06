import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Redacted, Schema } from "effect"
import * as Agent from "../../../../agent/Agent.ts"
import { ApiAccess, ApiKeys } from "../../../../blocks/saas/ApiKeys.ts"
import { Billing } from "../../../../blocks/saas/Billing.ts"
import { TeamSettings } from "../../../../blocks/saas/TeamSettings.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Tabs } from "../../../../Tabs.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { me, project, SettingsTag } from "../../domain/Analytics.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadReports } from "../../queries/ReloadReports.ts"
import { AnalyticsRoute, SIDEBAR } from "../../routes.ts"
import { Analytics, AnalyticsLive } from "../../services/Analytics.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/settings` and `/settings/:tab`: who's in the workspace, the API keys that send and read data,
// and the plan with its invoices. Each tab is an app block; this page only wires their requests to
// the service and passes back how each one settled.

const Tab = Schema.Literals(["team", "keys", "billing"])
type Tab = typeof Tab.Type

const SettingsPageMessage = UiSchema.TaggedEnum({
	SelectedTab: { tab: Tab },
	RequestedInvite: { email: Schema.String, role: Schema.String },
	RequestedRole: { person: Schema.String, role: Schema.String },
	RequestedRemove: { person: Schema.String },
	RequestedRevokeInvitation: { invitation: Schema.String },
	RequestedCreateKey: { name: Schema.String, access: ApiAccess, expires: Schema.String },
	RequestedRevokeKey: { id: Schema.String },
	RequestedForgetKey: {},
	RequestedCancel: {},
	RequestedResume: {},
	SucceededChange: { request: Schema.String, secret: Schema.NullOr(Schema.Redacted(Schema.String)) },
	FailedChange: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

const Change = Schema.Union([
	Schema.TaggedStruct("Invite", { email: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Role", { person: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Remove", { person: Schema.String }),
	Schema.TaggedStruct("RevokeInvitation", { id: Schema.String }),
	Schema.TaggedStruct("CreateKey", { name: Schema.String, access: ApiAccess, expires: Schema.String }),
	Schema.TaggedStruct("RevokeKey", { id: Schema.String }),
	Schema.TaggedStruct("Cancel", { cancelled: Schema.Boolean }),
])

/** Every settings change; each answers its request, and a new key comes back once. */
export class ChangeWorkspace extends Command.Service<ChangeWorkspace>()("analytics/ChangeWorkspace", {
	args: { request: Schema.String, change: Change },
	success: SettingsPageMessage,
	mode: "queue",
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Analytics.useSync((analytics) => ({ request, change }) => {
		const run: Effect.Effect<string | void, { readonly reason: string }> = change._tag === "Invite" ? analytics.invite(change.email, change.role)
			: change._tag === "Role" ? analytics.setRole(change.person, change.role)
			: change._tag === "Remove" ? analytics.removeMember(change.person)
			: change._tag === "RevokeInvitation" ? analytics.revokeInvitation(change.id)
			: change._tag === "CreateKey" ? analytics.createKey(change.name, change.access, change.expires)
			: change._tag === "RevokeKey" ? analytics.revokeKey(change.id)
			: analytics.setCancelled(change.cancelled)
		return run.pipe(Effect.match({
			onSuccess: (secret) => SettingsPageMessage.SucceededChange({ request, secret: typeof secret === "string" ? Redacted.make(secret) : null }),
			onFailure: ({ reason }) => SettingsPageMessage.FailedChange({ request, reason }),
		}))
	}))
}

const styles = stylex.create({
	body: { display: "grid", gap: space.lg, alignContent: "start", width: "100%", maxWidth: 880, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, "@container (max-width: 640px)": space.lg } },
})

const SettingsPageModel = Schema.Struct({
	outcome: Schema.NullOr(Outcome),
	/** the key just made, shown once; never saved */
	created: Schema.NullOr(Schema.Struct({ name: Schema.String, value: Schema.Redacted(Schema.String) })),
	draftKey: Schema.NullOr(Schema.String),
	seq: Schema.Number,
})
type SettingsPageModel = typeof SettingsPageModel.Type

const SettingsAgent = Agent.contract({
	component: "SettingsPage",
	message: SettingsPageMessage,
	id: () => "analytics-settings",
	label: () => "Settings",
	snapshot: { schema: Schema.Struct({ tab: Schema.String }), from: (_model: SettingsPageModel, props: { readonly tab: string }) => ({ tab: props.tab }) },
	actions: {
		SelectedTab: { description: "Show team, keys or billing" },
		RequestedInvite: { description: "Invite someone by email as owner, admin, member or viewer" },
	},
})

export const SettingsPageNoDeps = Html.component({
	name: "SettingsPage",
	props: Schema.Struct({ tab: Schema.String, now: Schema.String }),
	model: SettingsPageModel,
	message: SettingsPageMessage,
	reads: { locale: localeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
	// a new key's value never goes into history
	restore: (model) => ({ ...model, created: null, draftKey: null, outcome: null }),
}).make({
	init: () => ({ outcome: null, created: null, draftKey: null, seq: 0 }),
	subscriptions: ($) => [SettingsAgent($)],
	update: {
		SelectedTab: ($, { tab }) => $.run(Router.push(AnalyticsRoute, tab === "team" ? AnalyticsRoute.Settings() : AnalyticsRoute.SettingsTab({ params: { tab } })).pipe(Command.asNoop)),
		RequestedInvite: ($, { email, role }) => $.evolve({ outcome: pending("invite") }).run(ChangeWorkspace.make({ request: "invite", change: { _tag: "Invite", email, role } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedRole: ($, { person, role }) => $.evolve({ outcome: pending(person) }).run(ChangeWorkspace.make({ request: person, change: { _tag: "Role", person, role } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedRemove: ($, { person }) => $.evolve({ outcome: pending(person) }).run(ChangeWorkspace.make({ request: person, change: { _tag: "Remove", person } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedRevokeInvitation: ($, { invitation }) => $.run(ChangeWorkspace.make({ request: `revoke-invite:${invitation}`, change: { _tag: "RevokeInvitation", id: invitation } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedCreateKey: ($, { name, access, expires }) => $.evolve({ outcome: pending("create"), draftKey: name }).run(ChangeWorkspace.make({ request: "create", change: { _tag: "CreateKey", name, access, expires } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedRevokeKey: ($, { id }) => $.evolve({ outcome: pending(`revoke:${id}`) }).run(ChangeWorkspace.make({ request: `revoke:${id}`, change: { _tag: "RevokeKey", id } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedForgetKey: ($) => $.evolve({ created: null }),
		RequestedCancel: ($) => $.evolve({ outcome: pending("cancel") }).run(ChangeWorkspace.make({ request: "cancel", change: { _tag: "Cancel", cancelled: true } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedResume: ($) => $.evolve({ outcome: pending("resume") }).run(ChangeWorkspace.make({ request: "resume", change: { _tag: "Cancel", cancelled: false } }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededChange: ($, { request, secret }) => $.evolve({
				outcome: accepted(request),
				created: (c) => (secret === null ? c : { name: $.model.draftKey ?? "New key", value: secret }),
			}),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h, model) => {
		const tab: Tab = Schema.is(Tab)(h.props.tab) ? h.props.tab : "team"
		const result = h.queries.workspace
		const panel = (value: Tab) => QueryView(h, result, {
			label: "Loading settings",
			fill: true,
			loading: () => SkeletonList(h, { label: "Loading settings", shape: "rows", count: 5 }),
			copy: { Unreachable: "Couldn’t load settings." },
			retry: SettingsPageMessage.ClickedRetry(),
			ready: (w) => {
				switch (value) {
					case "team": return TeamSettings(h, {
						props: {
							people: w.members,
							roles: [
								{ value: "owner", label: "Owner", description: "Everything, including billing." },
								{ value: "admin", label: "Admin", description: "Manage members, keys and settings." },
								{ value: "member", label: "Member", description: "Build reports and dashboards." },
								{ value: "viewer", label: "Viewer", description: "Read reports. Doesn’t take a seat." },
							],
							me: me.id,
							editable: w.members.filter((m) => m.id !== me.id).map((m) => m.id),
							removable: w.members.filter((m) => m.id !== me.id).map((m) => m.id),
							invitations: w.invitations,
							inviteRoles: ["member", "admin", "viewer"],
							seats: { used: w.members.filter((m) => m.role !== "viewer").length, limit: w.plan.seats },
							invitation: model.outcome?._tag === "Accepted" && model.outcome.request === "invite" ? Redacted.make("https://larkspur.example/join/7Qm2-k9Xp") : null,
							outcome: model.outcome,
						},
						onEmit: only({
							RequestedInvite: ({ email, role }) => SettingsPageMessage.RequestedInvite({ email, role }),
							RequestedRole: ({ person, role }) => SettingsPageMessage.RequestedRole({ person, role }),
							RequestedRemove: ({ person }) => SettingsPageMessage.RequestedRemove({ person }),
							RequestedRevoke: ({ invitation }) => SettingsPageMessage.RequestedRevokeInvitation({ invitation }),
							RequestedAddSeats: () => SettingsPageMessage.SelectedTab({ tab: "billing" }),
						}),
					})
					case "keys": return ApiKeys(h, {
						props: { keys: w.keys, created: model.created === null ? null : model.created, outcome: model.outcome },
						onEmit: {
							RequestedCreate: ({ name, access, expires }) => SettingsPageMessage.RequestedCreateKey({ name, access, expires }),
							RequestedRevoke: ({ id }) => SettingsPageMessage.RequestedRevokeKey({ id }),
							RequestedForgetCreated: () => SettingsPageMessage.RequestedForgetKey(),
						},
					})
					case "billing": return Billing(h, {
						props: {
							currency: "USD", plan: w.plan, card: { brand: "Visa", last4: "4242", expires: "08/28" }, billingEmail: "billing@larkspur.studio", invoices: w.invoices,
							usage: [
								{ id: "events", label: "Events this month", used: w.eventsThisMonth, limit: 10_000_000, unit: "events", resets: "Resets Dec 1" },
								{ id: "seats", label: "Seats", used: w.members.filter((m) => m.role !== "viewer").length, limit: w.plan.seats, unit: "seats" },
							],
							outcome: model.outcome, locale: localeOf(h, undefined) ?? "en-US",
						},
						onEmit: only({
							RequestedCancel: () => SettingsPageMessage.RequestedCancel(),
							RequestedResume: () => SettingsPageMessage.RequestedResume(),
						}),
					})
				}
			},
		})
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: project.name, href: AnalyticsRoute.print(AnalyticsRoute.Overview()) }, { label: "Settings" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(Tabs(h, {
				label: "Settings",
				value: tab,
				items: [{ value: "team", label: "Team" }, { value: "keys", label: "API keys" }, { value: "billing", label: "Billing" }],
				onChange: (tab) => SettingsPageMessage.SelectedTab({ tab }),
				panel,
			}))),
		)
	},
})

export const SettingsPage = SettingsPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetWorkspace.layer, ChangeWorkspace.layer).pipe(Layer.provide(AnalyticsLive))))
