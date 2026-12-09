import { Alert } from "@effect/ui-native/kit/Alert"
import { Share } from "@effect/ui-native/kit/Share"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, UiSchema } from "effect/ui"
import { Layer, Redacted, Result, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { ApiAccess } from "../../../../domain/Saas.ts"
import { only } from "../../../../Emit.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { Members } from "../../../../native/Members.ts"
import { NotificationMatrix } from "../../../../native/NotificationMatrix.ts"
import { PageProp } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { Appearance } from "../../../../native/Appearance.ts"
import { mayChange, standingOfRole } from "../../../../domain/ChangePolicy.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { me } from "../../domain/Issue.ts"
import { inviteRoles, notifyChannels, notifyGroups, roles, SettingsChange } from "../../domain/Settings.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { GetSettings } from "../../queries/Settings.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeLabels, ChangeSettings, ChangeSla, ChangeTemplates, ChangeWorkflow } from "../../writes.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { IssueTemplates, SlaRules } from "./TeamRules.ts"
import { AiActivityLog } from "./AiActivity.ts"
import { CreditsSection } from "./Credits.ts"
import { sampleNow } from "../../../shared/clock.ts"
import { WorkflowStates } from "./Workflow.ts"
import { LabelSettings } from "./Labels.ts"

// Settings on a phone: members and invitations, the team's workflow, labels, SLAs and templates, notifications, appearance and API keys, one tab at a time as in
// the browser. A new key shows once in its sheet, with the system's share sheet to send it where it's
// needed; revoking one asks first. The AI tab holds the AI credits and spend limits, then puts back what the AI changed, above the keys. Importing from a spreadsheet is on the web.

// short labels: five fit across a phone
const tabs = [
	{ value: "members", label: "People" },
	{ value: "workflow", label: "Team" },
	{ value: "notifications", label: "Alerts" },
	{ value: "appearance", label: "Theme" },
	// what the AI changed, and the keys outside tools use
	{ value: "keys", label: "AI" },
] as const

const accessOptions = [
	{ value: "read", label: "Read" },
	{ value: "write", label: "Write" },
	{ value: "admin", label: "Admin" },
] as const
const expiryOptions = [
	{ value: "30", label: "30 days" },
	{ value: "90", label: "90 days" },
	{ value: "365", label: "1 year" },
	{ value: "never", label: "Never" },
] as const

const KeyDraft = Schema.Struct({ name: Schema.String, access: ApiAccess, expires: Schema.String, tried: Schema.Boolean })

const SettingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedTab: { tab: Schema.String },
	Requested: { request: Schema.String, change: SettingsChange },
	Settled: { request: Schema.String, secret: Schema.NullOr(Schema.Redacted(Schema.String)) },
	Refused: { request: Schema.String, reason: Schema.String },
	OpenedNewKey: {},
	ClosedNewKey: {},
	EditedKey: { draft: KeyDraft },
	PressedCreateKey: {},
	PressedShareKey: {},
	PressedRevokeKey: { id: Schema.String, name: Schema.String },
	Answered: { request: Schema.String, change: Schema.NullOr(SettingsChange) },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	row: { gap: t.space.xs, padding: t.space.md },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	mono: { ...t.type.code, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.faint },
	expiring: { color: t.color.warning },
	error: { ...t.type.body, color: t.color.danger },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.md },
	form: { gap: t.space.lg },
	group: { gap: t.space.xs },
	label: { ...t.type.control, color: t.color.fg },
	secret: { ...t.type.code, color: t.color.fg, padding: t.space.lg, borderRadius: t.corner.control, borderCurve: "continuous", backgroundColor: t.color.hover },
	note: { ...t.type.body, color: t.color.muted },
} as const))

const isPending = (outcome: Outcome | null, request: string) => outcome?._tag === "Pending" && outcome.request === request

/** A change, answering its request once settled; a new key's value comes back with it. */
const changed = (request: string, change: SettingsChange) =>
	ChangeSettings.make({ change }).pipe(Command.match({
		onSuccess: (secret) => SettingsMessage.Settled({ request, secret }),
		onFailure: (error) => SettingsMessage.Refused({ request, reason: error.reason }),
	}))

export const SettingsScreenNoDeps = Native.component({
	name: "TrackerSettings",
	props: Schema.Struct({ tab: Schema.String, now: Schema.optional(Schema.String), page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		tab: Schema.NullOr(Schema.String),
		outcome: Schema.NullOr(Outcome),
		newKey: Schema.NullOr(KeyDraft),
		/** the key just made, shown once; never kept past its sheet */
		created: Schema.NullOr(Schema.Struct({ name: Schema.String, value: Schema.Redacted(Schema.String) })),
	}),
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ tab: null, outcome: null, newKey: null, created: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PickedTab: ($, { tab }) => $.evolve({ tab, outcome: null }),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		Settled: ($, { request, secret }) =>
			request === "create" && secret !== null
				? $.evolve({ outcome: accepted(request), created: { name: $.model.newKey?.name.trim() || "New key", value: secret } })
				: $.evolve({ outcome: accepted(request) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		OpenedNewKey: ($) => $.evolve({ newKey: { name: "", access: "read", expires: "90", tried: false }, created: null, outcome: null }),
		// the key's value goes with the sheet
		ClosedNewKey: ($) => $.evolve({ newKey: null, created: null }),
		EditedKey: ($, { draft }) => $.evolve({ newKey: draft, outcome: null }),
		PressedCreateKey: ($) => {
			const draft = $.model.newKey
			if (draft === null || isPending($.model.outcome, "create")) return $.model
			if (draft.name.trim() === "") return $.evolve({ newKey: { ...draft, tried: true } })
			return $.evolve({ outcome: pending("create") }).run(changed("create", { _tag: "CreateKey", name: draft.name.trim(), access: draft.access, expires: draft.expires }))
		},
		PressedShareKey: ($) => ($.model.created === null ? $.model : $.run(Share.make({ message: Redacted.value($.model.created.value) }).pipe(Command.asNoop))),
		PressedRevokeKey: ($, { id, name }) =>
			$.run(
				Alert.make({
					title: `Revoke ${name}?`,
					message: "Anything using this key stops working at once.",
					buttons: [{ id: "keep", text: "Keep", style: "cancel" }, { id: "revoke", text: "Revoke", style: "destructive" }],
				}).pipe(Command.map((pressed) => SettingsMessage.Answered({ request: `revoke:${id}`, change: Result.getOrUndefined(pressed) === "revoke" ? { _tag: "RevokeKey", id } : null }))),
			),
		Answered: ($, { request, change }) => (change === null ? $.model : $.evolve({ outcome: pending(request) }).run(changed(request, change))),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const asked = model.tab ?? h.props.tab
		const tab = tabs.find((t) => t.value === (asked === "ai" || asked === "credits" ? "keys" : asked))?.value ?? "members"
		const result = h.queries.settings
		const header = SegmentedControl(h, { value: tab, label: "Settings", fullWidth: true, options: tabs, onChange: (value) => SettingsMessage.PickedTab({ tab: value }), testID: "settings-tabs" })
		// the team's rules read the workspace, not the settings
		if (tab === "workflow") {
			return h.view.style(s.screen).prop("testID", "settings").children(SettingsBody(h, { title: "Settings", titleInBar: true, page: h.props.page, children: [
				header, WorkflowStates(h, { key: "workflow" }), LabelSettings(h, { key: "labels" }), SlaRules(h, { key: "sla" }), IssueTemplates(h, { key: "templates" }),
			] }))
		}
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).prop("testID", "settings").children(SettingsBody(h, { title: "Settings", titleInBar: true, page: h.props.page, children: [
				header, h.view.children(QueryView(h, result, { label: "Loading settings", retry: SettingsMessage.PressedRetry(), ready: () => null })),
			] }))
		}
		const w = result.value
		const outcome = model.outcome
		const ask = (request: string, change: SettingsChange) => SettingsMessage.Requested({ request, change })
		const refusal = (request: string) => (outcome?._tag === "Refused" && outcome.request === request ? outcome.reason : null)

		const manager = mayChange("managers", standingOfRole(w.members.find((m) => m.id === me.id)?.role ?? "member"))
		const others = manager ? w.members.filter((m) => m.id !== me.id).map((m) => m.id) : []
		const draft = model.newKey
		const created = model.created
		const content = tab === "members"
			? SettingsSection(h, {
				title: "Members",
				description: `${w.members.length} people. Guests see only the teams they're added to.`,
				card: false,
				children: Members(h, {
					key: "members",
					props: {
						people: w.members, roles, me: me.id, editable: others, removable: others, suspendable: others, invitations: w.invitations,
						...(manager ? { invite: { roles: inviteRoles, note: "An invitation link works once, for 7 days." } } : { readOnly: "Only owners and admins can change who’s here." }),
						invitation: outcome?._tag === "Accepted" && outcome.request === "invite" ? Redacted.make("https://northstar.example/join/4Kd9-x2Tq") : null,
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
			: tab === "appearance"
			? Appearance(h, {
				key: "appearance",
				props: {
					workspace: w.appearance, personal: w.personal,
					...(outcome === null ? {} : { outcome }),
					...(mayChange("managers", standingOfRole(w.members.find((m) => m.id === me.id)?.role ?? "member")) ? {} : { readOnly: "Only owners and admins can change this." }),
				},
				onEmit: {
					RequestedWorkspace: ({ appearance }) => ask("workspace", { _tag: "Appearance", appearance }),
					RequestedPersonal: ({ personal }) => ask("personal", { _tag: "PersonalAppearance", personal }),
				},
			})
			: tab === "notifications"
			? SettingsSection(h, {
				title: "Notifications",
				description: "What you hear about, and where. Changes save as you make them.",
				card: false,
				children: NotificationMatrix(h, {
					key: "notify",
					props: { label: "Events by channel", channels: notifyChannels, groups: notifyGroups, value: w.notify.value, cadence: w.notify.cadence },
					onEmit: { RequestedChange: ({ value, cadence }) => ask("notify", { _tag: "Notify", value, cadence }) },
				}),
			})
			: SettingsSection(h, {
				title: "API keys",
				description: "Keys let scripts and other tools read and file issues as you.",
				aside: Button(h, { label: "New key", size: "sm", tone: "primary", onPress: SettingsMessage.OpenedNewKey(), testID: "new-key" }),
				card: "flush",
				children: w.keys.length === 0
					? h.text.style(s.empty).children("No keys yet.")
					: h.view.children(w.keys.map((k, i) => {
						const request = `revoke:${k.id}`
						const error = refusal(request)
						return h.view.key(k.id).style(s.row).prop("testID", `key-${k.id}`).children(
							h.view.style(s.line).children(
								h.text.style(s.name).prop("numberOfLines", 1).children(k.name),
								Badge(h, { label: accessOptions.find((a) => a.value === k.access)?.label ?? k.access, size: "sm" }),
							),
							h.text.style(s.mono).children(`${k.prefix}…`),
							h.text.style(s.meta).children(
								[k.created, k.lastUsed].join(" · "),
								k.expires !== undefined && h.text.style(s.expiring).children(` · ${k.expires}`),
							),
							h.view.style(s.line).children(
								Button(h, { label: "Revoke", size: "sm", emphasis: "ghost", tone: "danger", busy: isPending(outcome, request), onPress: SettingsMessage.PressedRevokeKey({ id: k.id, name: k.name }), testID: `revoke-key-${k.id}` }),
							),
							error !== null && h.text.style(s.error).prop("role", "alert").children(error),
							i < w.keys.length - 1 && RowSeparator(h, { inset: themeOf(h).space.md }),
						)
					})),
			})
		return h.view.style(s.screen).prop("testID", "settings").children(
			SettingsBody(h, { title: "Settings", titleInBar: true, page: h.props.page, children: tab === "keys" ? [header, CreditsSection(h, { key: "credits", props: { now: h.props.now ?? sampleNow } }), AiActivityLog(h, { key: "ai" }), content] : [header, content] }),
			Sheet(h, {
				key: "new-key",
				open: draft !== null,
				title: created === null ? "New API key" : `${created.name} is ready`,
				...(created === null ? {} : { description: "Copy it now. For your safety, it won't be shown again." }),
				onOpenChange: (open) => (open ? undefined : SettingsMessage.ClosedNewKey()),
				children: draft === null
					? []
					: created !== null
						? [h.view.style(s.form).children(
							h.text.style(s.secret).prop("selectable", true).prop("testID", "new-key-value").children(Redacted.value(created.value)),
							h.text.style(s.note).children("Share sends it to your password manager or a teammate."),
						)]
						: [h.view.style(s.form).children(
							TextField(h, {
								key: "name", label: "Name", value: draft.name, placeholder: "Release script",
								...(draft.tried && draft.name.trim() === "" ? { error: "Name the key, so you know what uses it." } : {}),
								onChange: (name) => SettingsMessage.EditedKey({ draft: { ...draft, name } }),
								testID: "new-key-name",
							}),
							h.view.key("access").style(s.group).children(
								h.text.style(s.label).children("Access"),
								SegmentedControl(h, { key: "access", value: draft.access, label: "Access", fullWidth: true, options: accessOptions, onChange: (value) => SettingsMessage.EditedKey({ draft: { ...draft, access: Schema.is(ApiAccess)(value) ? value : draft.access } }) }),
							),
							h.view.key("expires").style(s.group).children(
								h.text.style(s.label).children("Expires after"),
								ChipList(h, { label: "Expires after" }, expiryOptions.map((o) =>
									Chip(h, { label: o.label, selected: draft.expires === o.value, onPress: SettingsMessage.EditedKey({ draft: { ...draft, expires: o.value } }) }).key(o.value))),
							),
							refusal("create") !== null && h.text.style(s.error).prop("role", "alert").children(refusal("create")),
						)],
				footer: draft === null
					? []
					: created !== null
						? [
							Button(h, { label: "Done", emphasis: "ghost", onPress: SettingsMessage.ClosedNewKey() }),
							Button(h, { label: "Share", tone: "primary", onPress: SettingsMessage.PressedShareKey(), testID: "share-key" }),
						]
						: [Button(h, { label: "Create key", tone: "primary", busy: isPending(outcome, "create"), busyLabel: "Creating…", onPress: SettingsMessage.PressedCreateKey(), testID: "create-key" })],
			}),
		)
	},
})

export const SettingsScreen = SettingsScreenNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ChangeSettings.layer, GetWorkspace.layer, ListIssues.layer, ChangeWorkflow.layer, ChangeLabels.layer, ChangeSla.layer, ChangeTemplates.layer).pipe(Layer.provide(IssuesLive))))
