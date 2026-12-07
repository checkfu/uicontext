import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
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
import { channels, digestOptions, groups, me, roles } from "../../domain/Dashboard.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { DashboardRoute } from "../../routes.ts"
import { DashboardLive } from "../../services/Dashboard.ts"
import { ChangeSettings, type SettingsChange } from "../../writes.ts"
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
	RequestedResendInvitation: { invitation: Schema.String },
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

/** A change, answering its request once settled. */
const changed = (request: string, change: SettingsChange) =>
	ChangeSettings.make({ change }).pipe(Command.match({
		onSuccess: () => SettingsPageMessage.SucceededChange({ request }),
		onFailure: (error) => SettingsPageMessage.FailedChange({ request, reason: error.reason }),
	}))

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

const styles = stylex.create({
	body: { width: "100%", maxWidth: 880, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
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
		RequestedSaveProfile: ($, { name, title, zone }) => $.evolve({ outcome: pending("save") }).run(changed("save", { _tag: "Profile", name, title, zone })),
		RequestedNotify: ($, { keys, on }) => $.evolve({ outcome: pending("notify") }).run(changed("notify", { _tag: "Notify", keys, on })),
		RequestedDigest: ($, { digest }) => $.evolve({ outcome: pending("digest") }).run(changed("digest", { _tag: "Digest", digest })),
		RequestedInvite: ($, { email, role }) => $.evolve({ outcome: pending("invite") }).run(changed("invite", { _tag: "Invite", email, role })),
		RequestedRole: ($, { person, role }) => $.evolve({ outcome: pending(person) }).run(changed(person, { _tag: "Role", person, role })),
		RequestedRemove: ($, { person }) => $.evolve({ outcome: pending(person) }).run(changed(person, { _tag: "Remove", person })),
		RequestedRevokeInvitation: ($, { invitation }) => $.evolve({ outcome: pending(invitation) }).run(changed(invitation, { _tag: "RevokeInvitation", id: invitation })),
		RequestedResendInvitation: ($, { invitation }) => $.evolve({ outcome: pending(invitation) }).run(changed(invitation, { _tag: "ResendInvitation", id: invitation })),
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
						props: { channels, groups, on: s.notify, digest: s.digest, error: model.outcome?._tag === "Refused" ? model.outcome.reason : null, digestOptions },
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
							RequestedResend: ({ invitation }) => SettingsPageMessage.RequestedResendInvitation({ invitation }),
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
