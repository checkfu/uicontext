import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Appearance } from "../../../../native/Appearance.ts"
import { Button } from "../../../../native/Button.ts"
import { ConnectorCatalog } from "../../../../native/Connect.ts"
import { LargeTitle, PageProp } from "../../../../native/LargeTitle.ts"
import { Members } from "../../../../native/Members.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { me, nameOf } from "../../domain/Doc.ts"
import { AdminChange, AgentMode, agentModes, type AiSettings, appConnector, AppChange, inviteRoles, isAdmin, models, roles, settingsTabs, tokenCopy, tokenKey, toolAddress, visibleApps } from "../../domain/Settings.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { ChangeApp, ChangeSettings, CreateToken, GetSettings, RevokeToken, SetAi } from "../../queries/Settings.ts"
import { ApiKeys } from "../../../../native/ApiKeys.ts"

// The workspace's settings on a phone: its AI, members and invitations, and the look, one tab at a
// time as in the browser. Notifications has a screen of its own in the drawer. The pieces are the
// kit's native ones; this screen passes their requests to the service and hands back how each settled.

const SettingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedTab: { tab: Schema.String },
	Requested: { request: Schema.String, change: AdminChange },
	RequestedApp: { change: AppChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	PickedModel: { model: Schema.String },
	RequestedToken: { label: Schema.String },
	CreatedToken: { label: Schema.String, token: Schema.Redacted(Schema.String) },
	RequestedRevokeToken: { id: Schema.String },
	ForgotToken: {},
	PickedMode: { mode: Schema.String },
	EditedPersonal: { text: Schema.String },
	EditedWorkspace: { text: Schema.String },
	PressedSaveInstructions: {},
})

// four fit across a phone, with short words: Apps holds the connected apps and the AI tools' tokens,
// and Notifications and Agents have screens of their own
const tabs = settingsTabs.filter((t) => t.value !== "notifications" && t.value !== "connections" && t.value !== "agents").map((t) => (t.value === "apps" ? { ...t, label: "Apps" } : t))
type Tab = (typeof tabs)[number]["value"]
const isTab = (tab: string): tab is Tab => tabs.some((t) => t.value === tab)
const isMode = Schema.is(AgentMode)

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	stack: { gap: t.space.lg },
	apps: { gap: t.space.xxl },
	note: { ...t.type.meta, color: t.color.muted },
	refused: { ...t.type.meta, color: t.color.danger },
} as const))

const changed = (request: string, change: AdminChange) =>
	ChangeSettings.make({ change }).pipe(Command.match({
		onSuccess: () => SettingsMessage.Settled({ request }),
		onFailure: ({ reason }) => SettingsMessage.Refused({ request, reason }),
	}))

const changedApp = (change: AppChange) =>
	ChangeApp.make({ change }).pipe(Command.match({
		onSuccess: () => SettingsMessage.Settled({ request: change.id }),
		onFailure: ({ reason }) => SettingsMessage.Refused({ request: change.id, reason }),
	}))

const savedAi = (request: string, ai: AiSettings) =>
	SetAi.make({ ai }).pipe(Command.match({
		onSuccess: () => SettingsMessage.Settled({ request }),
		onFailure: ({ reason }) => SettingsMessage.Refused({ request, reason }),
	}))

export const SettingsScreen = Native.component({
	name: "DocSettings",
	props: Schema.Struct({ tab: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		tab: Schema.NullOr(Schema.String), outcome: Schema.NullOr(Outcome), personal: Schema.NullOr(Schema.String), workspace: Schema.NullOr(Schema.String),
		/** the token just made, shown once; never kept past its sheet */
		created: Schema.NullOr(Schema.Struct({ name: Schema.String, value: Schema.Redacted(Schema.String) })),
	}),
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ tab: null, outcome: null, personal: null, workspace: null, created: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PickedTab: ($, { tab }) => $.evolve({ tab, outcome: null }),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		RequestedApp: ($, { change }) => $.evolve({ outcome: pending(change.id) }).run(changedApp(change)),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request), ...(request === "instructions" ? { personal: null, workspace: null } : {}) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		PickedModel: ($, { model }) => {
			const ai = AsyncResult.getOrElse($.queries.settings, () => null)?.ai
			return ai == null ? $.model : $.evolve({ outcome: pending("model") }).run(savedAi("model", { ...ai, model }))
		},
		PickedMode: ($, { mode }) => {
			const ai = AsyncResult.getOrElse($.queries.settings, () => null)?.ai
			return ai == null || !isMode(mode) ? $.model : $.evolve({ outcome: pending("mode") }).run(savedAi("mode", { ...ai, mode }))
		},
		RequestedToken: ($, { label }) => $.evolve({ outcome: pending("create") }).run(CreateToken.make({ label }).pipe(Command.match({
			onSuccess: (token) => SettingsMessage.CreatedToken({ label, token }),
			onFailure: ({ reason }) => SettingsMessage.Refused({ request: "create", reason }),
		}))),
		CreatedToken: ($, { label, token }) => $.evolve({ outcome: accepted("create"), created: { name: label, value: token } }),
		RequestedRevokeToken: ($, { id }) => $.run(RevokeToken.make({ id })),
		ForgotToken: ($) => $.evolve({ created: null, outcome: null }),
		EditedPersonal: ($, { text }) => $.evolve({ personal: text }),
		EditedWorkspace: ($, { text }) => $.evolve({ workspace: text }),
		PressedSaveInstructions: ($) => {
			const ai = AsyncResult.getOrElse($.queries.settings, () => null)?.ai
			if (ai == null) return $.model
			return $.evolve({ outcome: pending("instructions") }).run(savedAi("instructions", { ...ai, personal: $.model.personal ?? ai.personal, workspace: $.model.workspace ?? ai.workspace }))
		},
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const asked = model.tab ?? (h.props.tab === "connections" ? "apps" : h.props.tab)
		const tab: Tab = isTab(asked) ? asked : "ai"
		const outcome = model.outcome
		const ask = (request: string, change: AdminChange) => SettingsMessage.Requested({ request, change })
		const refusal = (request: string) => outcome?._tag === "Refused" && outcome.request === request ? h.text.style(s.refused).prop("role", "alert").children(outcome.reason) : null
		const header = SegmentedControl(h, { value: tab, label: "Settings", fullWidth: true, size: "sm", options: tabs, onChange: (value) => SettingsMessage.PickedTab({ tab: value }), testID: "settings-tabs" })
		const result = h.queries.settings
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).prop("testID", "settings").children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading settings", fill: true, retry: SettingsMessage.PressedRetry(), ready: () => null }))
		}
		const { admin: w, ai, apps, tokens } = result.value
		const admin = isAdmin(w, me.id)
		const others = admin ? w.members.filter((m) => m.id !== me.id).map((m) => m.id) : []
		const personal = model.personal ?? ai.personal
		const workspace = model.workspace ?? ai.workspace
		const saving = outcome?._tag === "Pending" && outcome.request === "instructions"
		const content = tab === "ai"
			? h.view.style(s.stack).children(
				SettingsSection(h, {
					title: "Model",
					description: admin ? "What Ask, Ask AI on a page and agents run on." : "Owners and admins pick the model.",
					card: "padded",
					children: h.view.style(s.stack).children(
						RadioGroup(h, {
							ariaLabel: "Model",
							value: ai.model,
							disabled: !admin,
							options: models.map((m) => ({ value: m.id, label: m.label })),
							onChange: (model) => SettingsMessage.PickedModel({ model }),
							testID: "ai-model",
						}),
						refusal("model"),
					),
				}),
				SettingsSection(h, {
					title: "When the agent edits a page",
					description: "Creating pages, changing database rows and commenting always wait for your approval.",
					card: "padded",
					children: h.view.style(s.stack).children(
						RadioGroup(h, {
							ariaLabel: "When the agent edits a page",
							value: ai.mode,
							options: agentModes.map((m) => ({ value: m.id, label: m.label, description: m.hint })),
							onChange: (mode) => SettingsMessage.PickedMode({ mode }),
							testID: "ai-mode",
						}),
						refusal("mode"),
					),
				}),
				SettingsSection(h, {
					title: "Instructions",
					description: "Yours reach only your agent. The workspace’s reach everyone’s.",
					card: "padded",
					children: h.view.style(s.stack).children(
						TextField(h, { label: "Your instructions", value: personal, multiline: true, onChange: (text) => SettingsMessage.EditedPersonal({ text }), testID: "ai-personal" }),
						TextField(h, {
							label: "Workspace instructions", value: workspace, multiline: true, disabled: !admin,
							...(admin ? {} : { hint: "Owners and admins write these." }),
							onChange: (text) => SettingsMessage.EditedWorkspace({ text }), testID: "ai-workspace",
						}),
						refusal("instructions"),
						Button(h, {
							label: saving ? "Saving…" : "Save instructions",
							tone: "primary",
							disabled: saving || (personal === ai.personal && workspace === ai.workspace),
							onPress: SettingsMessage.PressedSaveInstructions(),
							testID: "ai-save",
						}),
					),
				}),
			)
			: tab === "members"
			? SettingsSection(h, {
				title: "Members",
				description: `${w.members.length} people and agents. Guests see only the pages shared with them.`,
				card: false,
				children: Members(h, {
					key: "members",
					props: {
						people: w.members, roles, me: me.id, editable: others, removable: others, suspendable: others, invitations: w.invitations,
						...(admin ? { invite: { roles: inviteRoles, note: "An invitation link works once, for 7 days." } } : { readOnly: "Only owners and admins can change who’s here." }),
						invitation: outcome?._tag === "Accepted" && outcome.request === "invite" ? Redacted.make("https://oakline.example/join/4Fp9-k2Rw") : null,
						removeNote: "Their pages stay, and anything shared only with them moves to you.",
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
			: tab === "apps"
			? h.view.style(s.apps).children(SettingsSection(h, {
				title: "Connected apps",
				description: "Outside apps Brain AI may search, preview and act in, through the account that connected them.",
				card: false,
				children: [
					outcome?._tag === "Refused" && apps.some((a) => a.id === outcome.request) ? h.text.style(s.refused).prop("role", "alert").children(outcome.reason) : null,
					ConnectorCatalog(h, {
						key: "apps",
						props: { label: "Connected apps", layout: "row", connectors: visibleApps(apps, me.id).map((a) => appConnector(a, { me: me.id, admin }, nameOf)) },
						onEmit: only({
							RequestedConnect: ({ id }) => SettingsMessage.RequestedApp({ change: { _tag: "Connect", id } }),
							RequestedReconnect: ({ id }) => SettingsMessage.RequestedApp({ change: { _tag: "Connect", id } }),
							RequestedDisconnect: ({ id }) => SettingsMessage.RequestedApp({ change: { _tag: "Disconnect", id } }),
							RequestedSecondary: ({ id }) => SettingsMessage.RequestedApp({ change: { _tag: "Share", id, shared: apps.find((a) => a.id === id)?.shared !== true } }),
							RequestedApplies: ({ id, values }) => SettingsMessage.RequestedApp({ change: { _tag: "Uses", id, uses: values } }),
						}),
					}),
				],
			}),
			// the AI tools' tokens, the browser's Connections tab
			ApiKeys(h, {
				key: "tokens",
				props: { keys: tokens.map((t) => tokenKey(t)), created: model.created, outcome, asks: [], usage: toolAddress("https://brain.oakline.example"), copy: tokenCopy },
				onEmit: {
					RequestedCreate: ({ name }) => SettingsMessage.RequestedToken({ label: name }),
					RequestedRevoke: ({ id }) => SettingsMessage.RequestedRevokeToken({ id }),
					RequestedForgetCreated: () => SettingsMessage.ForgotToken(),
				},
			}))
			: Appearance(h, {
				key: "appearance",
				props: { workspace: w.appearance, personal: w.personal, ...(outcome === null ? {} : { outcome }), ...(admin ? {} : { readOnly: "Only owners and admins can change this." }) },
				onEmit: {
					RequestedWorkspace: ({ appearance }) => ask("workspace", { _tag: "Appearance", appearance }),
					RequestedPersonal: ({ personal }) => ask("personal", { _tag: "PersonalAppearance", personal }),
				},
			})
		return h.view.style(s.screen).prop("testID", "settings").children(SettingsBody(h, { title: "Settings", titleInBar: true, page: h.props.page, children: [header, content] }))
	},
})
