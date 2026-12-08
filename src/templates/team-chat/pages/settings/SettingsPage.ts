import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Redacted, Schema } from "effect"
import { Appearance } from "../../../../Appearance.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Members } from "../../../../Members.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SettingsBody } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Tabs } from "../../../../Tabs.ts"
import { Teams } from "../../../../Teams.ts"
import { sx } from "../../../../Sx.ts"
import { color, space } from "../../../../tokens.stylex.ts"
import { AdminChange, inviteRoles, isAdmin, isSettingsTab, roles, type SettingsTab, settingsTabs } from "../../domain/Settings.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { ChangeSettings, GetSettings } from "../../queries/Settings.ts"
import { TeamChatRoute } from "../../routes.ts"
import { ChatLive } from "../../services/Chat.ts"

// `/settings/:tab`: who's in the workspace and who's invited, the teams people mention to reach a
// group at once, and how the workspace looks. Each tab is a kit piece;
// this page passes their requests to the service and hands back how each settled.

const SettingsPageMessage = UiSchema.TaggedEnum({
	SelectedTab: { tab: Schema.String },
	Requested: { request: Schema.String, change: AdminChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	// the tabs sit in the settings column, so they line up with the title and the cards under them
	toolbar: { boxSizing: "border-box", width: "100%", maxWidth: 880, marginInline: "auto", paddingTop: { default: 32, "@container (max-width: 560px)": space.xl },
		paddingInline: { default: space.xxl, "@container (max-width: 560px)": space.lg } },
	tabs: { gap: 0 },
	panel: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
})

/** A change, answered once it settles. */
const changed = (request: string, change: AdminChange) =>
	ChangeSettings.make({ change }).pipe(Command.match({
		onSuccess: () => SettingsPageMessage.Settled({ request }),
		onFailure: ({ reason }) => SettingsPageMessage.Refused({ request, reason }),
	}))

export const SettingsPageNoDeps = Html.component({
	name: "ChatSettingsPage",
	props: Schema.Struct({ tab: Schema.String, me: Schema.String }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: SettingsPageMessage,
	queries: { settings: { query: GetSettings, args: () => ({}) } },
	restore: () => ({ outcome: null }),
}).make({
	init: () => ({ outcome: null }),
	update: {
		SelectedTab: ($, { tab }) => $.evolve({ outcome: null }).run(Router.push(TeamChatRoute, tab === "members" ? TeamChatRoute.Settings() : TeamChatRoute.SettingsTab({ params: { tab } })).pipe(Command.asNoop)),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const tab: SettingsTab = isSettingsTab(h.props.tab) ? h.props.tab : "members"
		const me = h.props.me
		const ask = (request: string, change: AdminChange) => SettingsPageMessage.Requested({ request, change })
		const panel = (value: SettingsTab) => QueryView(h, h.queries.settings, {
				label: "Loading settings",
				loading: () => SkeletonList(h, { label: "Loading settings", shape: "rows", count: 5 }),
				copy: { Unreachable: "Couldn’t load settings." },
				retry: SettingsPageMessage.ClickedRetry(),
				ready: (w) => {
					const admin = isAdmin(w, me)
					switch (value) {
						case "members": {
							const others = admin ? w.members.filter((m) => m.id !== me).map((m) => m.id) : []
							return SettingsBody(h, { title: "Members", headingLevel: 1, lead: "Guests see only the channels they’re added to.", children: Members(h, {
								key: "members",
								props: {
									people: w.members, roles, me, editable: others, removable: others, suspendable: others, invitations: w.invitations,
									...(admin ? { invite: { roles: inviteRoles, note: "An invitation link works once, for 7 days." } } : { readOnly: "Only owners and admins can change who’s here." }),
									invitation: model.outcome?._tag === "Accepted" && model.outcome.request === "invite" ? Redacted.make("https://northwind.example/join/7Hq2-m4Lx") : null,
									outcome: model.outcome,
									removeNote: "Their messages stay. Their DMs close.",
									agentId: "team-chat-members",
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
						case "teams": return SettingsBody(h, { title: "Teams", headingLevel: 1, lead: "Mention a team to reach everyone in it: @design.", children: Teams(h, {
							key: "teams",
							props: {
								teams: w.teams,
								people: w.members.filter((m) => m.gone === undefined && m.suspended !== true).map((m) => ({ id: m.id, name: m.name, kind: m.kind })),
								outcome: model.outcome,
								agentId: "team-chat-teams",
								...(admin ? {} : { readOnly: "Only owners and admins manage teams." }),
							},
							onEmit: {
								RequestedCreate: ({ name }) => ask("create", { _tag: "CreateTeam", name }),
								RequestedRename: ({ team, name }) => ask(team, { _tag: "RenameTeam", team, name }),
								RequestedArchive: ({ team, archived }) => ask(team, { _tag: "ArchiveTeam", team, archived }),
								RequestedMember: ({ team, person, member }) => ask(team, { _tag: "TeamMember", team, person, member }),
							},
						}) })
						case "appearance": return SettingsBody(h, { title: "Appearance", headingLevel: 1, children: Appearance(h, {
							key: "appearance",
							props: { workspace: w.appearance, personal: w.personal, outcome: model.outcome, ...(admin ? {} : { readOnly: "Only owners and admins can change this." }) },
							onEmit: {
								RequestedWorkspace: ({ appearance }) => ask("workspace", { _tag: "Appearance", appearance }),
								RequestedPersonal: ({ personal }) => ask("personal", { _tag: "PersonalAppearance", personal }),
							},
						}) })
					}
				},
			})
		return h.div.attrs(sx(styles.page)).children(Tabs(h, {
			label: "Settings",
			value: tab,
			items: settingsTabs,
			onChange: (tab) => SettingsPageMessage.SelectedTab({ tab }),
			panel,
			style: styles.tabs,
			toolbarStyle: styles.toolbar,
			panelStyle: styles.panel,
		}))
	},
})

export const SettingsPage = SettingsPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ChangeSettings.layer).pipe(Layer.provide(ChatLive))))
