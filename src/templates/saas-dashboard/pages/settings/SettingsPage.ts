import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { NotificationSettings } from "../../../../blocks/saas/NotificationSettings.ts"
import { ProfileSettings } from "../../../../blocks/saas/ProfileSettings.ts"
import { TeamSettings } from "../../../../blocks/saas/TeamSettings.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Tabs } from "../../../../Tabs.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { frame } from "../../../../AppFrame.ts"
import { me, SettingsTag } from "../../domain/Dashboard.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { DashboardRoute } from "../../routes.ts"
import { Dashboard, DashboardLive } from "../../services/Dashboard.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/settings` and `/settings/:tab`: your profile, what you're notified about, and the team. Each tab
// is an app block; this page wires their requests to the service and passes back how each settled.

const Tab = Schema.Literals(["profile", "notifications", "team"])
type Tab = typeof Tab.Type

const SettingsPageMessage = UiSchema.TaggedEnum({
	SelectedTab: { tab: Tab },
	RequestedSaveProfile: { name: Schema.String, title: Schema.String, zone: Schema.String },
	RequestedNotify: { keys: Schema.Array(Schema.String), on: Schema.Boolean },
	RequestedDigest: { digest: Schema.String },
	RequestedInvite: { email: Schema.String, role: Schema.String },
	RequestedRole: { person: Schema.String, role: Schema.String },
	RequestedRemove: { person: Schema.String },
	RequestedRevokeInvitation: { invitation: Schema.String },
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

const Change = Schema.Union([
	Schema.TaggedStruct("Profile", { name: Schema.String, title: Schema.String, zone: Schema.String }),
	Schema.TaggedStruct("Notify", { keys: Schema.Array(Schema.String), on: Schema.Boolean }),
	Schema.TaggedStruct("Digest", { digest: Schema.String }),
	Schema.TaggedStruct("Invite", { email: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Role", { person: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Remove", { person: Schema.String }),
	Schema.TaggedStruct("RevokeInvitation", { id: Schema.String }),
])

/** Every settings change; each answers its request. */
export class ChangeSettings extends Command.Service<ChangeSettings>()("dashboard/ChangeSettings", {
	args: { request: Schema.String, change: Change },
	success: SettingsPageMessage,
	mode: "queue",
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ request, change }) => {
		const run = (() => {
			switch (change._tag) {
				case "Profile": return dashboard.saveProfile(change)
				case "Notify": return dashboard.setNotify(change.keys, change.on)
				case "Digest": return dashboard.setDigest(change.digest)
				case "Invite": return dashboard.invite(change.email, change.role)
				case "Role": return dashboard.setRole(change.person, change.role)
				case "Remove": return dashboard.removeMember(change.person)
				case "RevokeInvitation": return dashboard.revokeInvitation(change.id)
			}
		})()
		return (run as Effect.Effect<void, { readonly reason: string }>).pipe(Effect.match({
			onSuccess: () => SettingsPageMessage.SucceededChange({ request }),
			onFailure: (error) => SettingsPageMessage.FailedChange({ request, reason: error.reason }),
		}))
	}))
}

const SettingsModel = Schema.Struct({ outcome: Schema.NullOr(Outcome) })
type SettingsModel = typeof SettingsModel.Type

const SettingsAgent = Agent.contract({
	component: "SettingsPage",
	message: SettingsPageMessage,
	id: () => "dashboard-settings",
	label: () => "Settings",
	snapshot: { schema: Schema.Struct({ outcome: Schema.NullOr(Outcome) }), from: (model: SettingsModel) => ({ outcome: model.outcome }) },
	actions: {
		SelectedTab: { description: "Open the profile, notifications or team tab" },
		RequestedInvite: { description: "Invite someone to the team by email, as member or admin" },
	},
})

const channels = [{ id: "app", label: "In the app" }, { id: "email", label: "Email" }]
const groups = [
	{ title: "Accounts", events: [
		{ id: "payment", label: "A payment fails", description: "Charges that were declined or couldn’t be made." },
		{ id: "risk", label: "An account becomes at risk", description: "Health drops below 50, or the account sets itself to cancel." },
		{ id: "signup", label: "A trial starts" },
	] },
	{ title: "Team", events: [
		{ id: "mention", label: "Someone mentions you", locked: { channels: ["app"], reason: "Mentions always show in the app." } },
	] },
]
const roles = [
	{ value: "owner", label: "Owner", description: "Everything, including billing and deleting the workspace." },
	{ value: "admin", label: "Admin", description: "Manage members and every account." },
	{ value: "member", label: "Member", description: "Work with accounts and write notes." },
]

const styles = stylex.create({
	body: { width: "100%", maxWidth: 880, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 640px)": space.lg } },
})

const tabRoute = (tab: Tab) => (tab === "profile" ? DashboardRoute.Settings() : DashboardRoute.SettingsTab({ params: { tab } }))

export const SettingsPageNoDeps = Html.component({
	name: "SettingsPage",
	props: Schema.Struct({ tab: Schema.String, now: Schema.String }),
	model: SettingsModel,
	message: SettingsPageMessage,
	reads: { locale: localeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
	restore: (model) => ({ ...model, outcome: null }),
}).make({
	init: () => ({ outcome: null }),
	subscriptions: ($) => [SettingsAgent($)],
	update: {
		SelectedTab: ($, { tab }) => $.evolve({ outcome: null }).run(Router.push(DashboardRoute, tabRoute(tab)).pipe(Command.asNoop)),
		RequestedSaveProfile: ($, { name, title, zone }) => $.evolve({ outcome: pending("save") }).run(ChangeSettings.make({ request: "save", change: { _tag: "Profile", name, title, zone } })),
		RequestedNotify: ($, { keys, on }) => $.evolve({ outcome: pending("notify") }).run(ChangeSettings.make({ request: "notify", change: { _tag: "Notify", keys, on } })),
		RequestedDigest: ($, { digest }) => $.evolve({ outcome: pending("digest") }).run(ChangeSettings.make({ request: "digest", change: { _tag: "Digest", digest } })),
		RequestedInvite: ($, { email, role }) => $.evolve({ outcome: pending("invite") }).run(ChangeSettings.make({ request: "invite", change: { _tag: "Invite", email, role } })),
		RequestedRole: ($, { person, role }) => $.evolve({ outcome: pending("role") }).run(ChangeSettings.make({ request: "role", change: { _tag: "Role", person, role } })),
		RequestedRemove: ($, { person }) => $.evolve({ outcome: pending("remove") }).run(ChangeSettings.make({ request: "remove", change: { _tag: "Remove", person } })),
		RequestedRevokeInvitation: ($, { invitation }) => $.evolve({ outcome: pending("revoke") }).run(ChangeSettings.make({ request: "revoke", change: { _tag: "RevokeInvitation", id: invitation } })),
		SucceededChange: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadDashboard.make()),
	},
	view: (h, model) => {
		const tab: Tab = Schema.is(Tab)(h.props.tab) ? h.props.tab : "profile"
		const result = h.queries.settings
		const panel = (value: Tab) => QueryView(h, result, {
			label: "Loading settings",
			fill: true,
			loading: () => SkeletonList(h, { label: "Loading settings", shape: "rows", count: 5 }),
			copy: { Unreachable: "Couldn’t load settings." },
			retry: SettingsPageMessage.ClickedRetry(),
			ready: (s) => {
				switch (value) {
					case "profile": return ProfileSettings(h, {
						key: "profile",
						props: { profile: s.profile, now: h.props.now, outcome: model.outcome },
						onEmit: only({
							RequestedSave: (draft) => SettingsPageMessage.RequestedSaveProfile(draft),
						}),
					})
					case "notifications": return NotificationSettings(h, {
						key: "notifications",
						props: { channels, groups, on: s.notify, digest: s.digest, error: model.outcome?._tag === "Refused" ? model.outcome.reason : null,
							digestOptions: [{ value: "never", label: "Never" }, { value: "daily", label: "Every morning" }, { value: "weekly", label: "Monday mornings" }] },
						onEmit: {
							RequestedChange: ({ keys, on }) => SettingsPageMessage.RequestedNotify({ keys, on }),
							RequestedDigest: ({ digest }) => SettingsPageMessage.RequestedDigest({ digest }),
						},
					})
					case "team": return TeamSettings(h, {
						key: "team",
						props: {
							people: s.members, roles, me: me.id,
							editable: s.members.filter((m) => m.id !== me.id).map((m) => m.id),
							removable: s.members.filter((m) => m.id !== me.id).map((m) => m.id),
							invitations: s.invitations, inviteRoles: ["member", "admin"],
							seats: { used: s.members.length + s.invitations.length, limit: 10 },
							outcome: model.outcome,
						},
						onEmit: only({
							RequestedInvite: ({ email, role }) => SettingsPageMessage.RequestedInvite({ email, role }),
							RequestedRole: ({ person, role }) => SettingsPageMessage.RequestedRole({ person, role }),
							RequestedRemove: ({ person }) => SettingsPageMessage.RequestedRemove({ person }),
							RequestedRevoke: ({ invitation }) => SettingsPageMessage.RequestedRevokeInvitation({ invitation }),
						}),
					})
				}
			},
		})
		return h.div.attrs(sx(frame.page)).children(
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(Tabs(h, {
				label: "Settings",
				value: tab,
				items: [{ value: "profile", label: "Profile" }, { value: "notifications", label: "Notifications" }, { value: "team", label: "Team" }],
				onChange: (tab) => SettingsPageMessage.SelectedTab({ tab }),
				panel,
			}))),
		)
	},
})

export const SettingsPage = SettingsPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ChangeSettings.layer).pipe(Layer.provide(DashboardLive))))
