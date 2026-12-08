import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Appearance } from "../../../../native/Appearance.ts"
import { Members } from "../../../../native/Members.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { Teams } from "../../../../native/Teams.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { AdminChange, inviteRoles, isAdmin, isSettingsTab, roles, type SettingsTab, settingsTabs } from "../../domain/Settings.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { ChangeSettings, GetSettings } from "../../queries/Settings.ts"

// The workspace's settings on a phone: members and invitations, teams, and the theme, one tab at a
// time as in the browser. The pieces are the kit's native ones; this screen passes their requests to
// the service and hands back how each settled.

const SettingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedTab: { tab: Schema.String },
	Requested: { request: Schema.String, change: AdminChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
})

const styles = themed((t) => ({ screen: { flex: 1, backgroundColor: t.color.app } } as const))

const changed = (request: string, change: AdminChange) =>
	ChangeSettings.make({ change }).pipe(Command.match({
		onSuccess: () => SettingsMessage.Settled({ request }),
		onFailure: ({ reason }) => SettingsMessage.Refused({ request, reason }),
	}))

export const SettingsScreen = Native.component({
	name: "ChatSettings",
	props: Schema.Struct({ tab: Schema.String, me: Schema.String }),
	model: Schema.Struct({ tab: Schema.NullOr(Schema.String), outcome: Schema.NullOr(Outcome) }),
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ tab: null, outcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadChat.make()),
		PickedTab: ($, { tab }) => $.evolve({ tab, outcome: null }),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const asked = model.tab ?? h.props.tab
		const tab: SettingsTab = isSettingsTab(asked) ? asked : "members"
		const me = h.props.me
		const outcome = model.outcome
		const ask = (request: string, change: AdminChange) => SettingsMessage.Requested({ request, change })
		const header = SegmentedControl(h, { value: tab, label: "Settings", fullWidth: true, options: settingsTabs, onChange: (value) => SettingsMessage.PickedTab({ tab: value }), testID: "settings-tabs" })
		const result = h.queries.settings
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).prop("testID", "settings").children(SettingsBody(h, { title: "Settings", titleInBar: true, children: [
				header, h.view.children(QueryView(h, result, { label: "Loading settings", retry: SettingsMessage.PressedRetry(), ready: () => null })),
			] }))
		}
		const w = result.value
		const admin = isAdmin(w, me)
		const others = admin ? w.members.filter((m) => m.id !== me).map((m) => m.id) : []
		const content = tab === "members"
			? SettingsSection(h, {
				title: "Members",
				description: `${w.members.length} people and agents. Guests see only the channels they're added to.`,
				card: false,
				children: Members(h, {
					key: "members",
					props: {
						people: w.members, roles, me, editable: others, removable: others, suspendable: others, invitations: w.invitations,
						...(admin ? { invite: { roles: inviteRoles, note: "An invitation link works once, for 7 days." } } : { readOnly: "Only owners and admins can change who’s here." }),
						invitation: outcome?._tag === "Accepted" && outcome.request === "invite" ? Redacted.make("https://northwind.example/join/7Hq2-m4Lx") : null,
						removeNote: "Their messages stay. Their DMs close.",
						...(outcome === null ? {} : { outcome }),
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
				}),
			})
			: tab === "teams"
			? SettingsSection(h, {
				title: "Teams",
				description: "Mention a team to reach everyone in it: @design.",
				card: false,
				children: Teams(h, {
					key: "teams",
					props: {
						teams: w.teams,
						people: w.members.filter((m) => m.gone === undefined && m.suspended !== true).map((m) => ({ id: m.id, name: m.name, kind: m.kind })),
						...(outcome === null ? {} : { outcome }),
						...(admin ? {} : { readOnly: "Only owners and admins manage teams." }),
					},
					onEmit: {
						RequestedCreate: ({ name }) => ask("create", { _tag: "CreateTeam", name }),
						RequestedRename: ({ team, name }) => ask(team, { _tag: "RenameTeam", team, name }),
						RequestedArchive: ({ team, archived }) => ask(team, { _tag: "ArchiveTeam", team, archived }),
						RequestedMember: ({ team, person, member }) => ask(team, { _tag: "TeamMember", team, person, member }),
					},
				}),
			})
			: Appearance(h, {
				key: "appearance",
				props: { workspace: w.appearance, personal: w.personal, ...(outcome === null ? {} : { outcome }), ...(admin ? {} : { readOnly: "Only owners and admins can change this." }) },
				onEmit: {
					RequestedWorkspace: ({ appearance }) => ask("workspace", { _tag: "Appearance", appearance }),
					RequestedPersonal: ({ personal }) => ask("personal", { _tag: "PersonalAppearance", personal }),
				},
			})
		return h.view.style(s.screen).prop("testID", "settings").children(SettingsBody(h, { title: "Settings", titleInBar: true, children: [header, content] }))
	},
})
