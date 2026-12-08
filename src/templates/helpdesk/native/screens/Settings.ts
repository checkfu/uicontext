import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { PageProp } from "../../../../native/LargeTitle.ts"
import { Members } from "../../../../native/Members.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TagInput } from "../../../../native/TagInput.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { knownTags, macroVariables, me, Priority, priorityLabel, Status, statusLabel, statuses } from "../../domain/Helpdesk.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListTickets } from "../../queries/ListTickets.ts"
import { HelpdeskRoute } from "../../routes.ts"
import { SettingsChange } from "../../services/Helpdesk.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { ChangeSettings } from "../../writes.ts"

// Helpdesk settings on a phone: SLA targets, macros, the team and the channels, one tab at a time as
// in the browser. A priority's targets save together; a macro opens in a sheet to write, and its
// delete asks again in the same place. Switches and roles save at once.

const tabs = [
	{ value: "slas", label: "SLAs" },
	{ value: "macros", label: "Macros" },
	{ value: "team", label: "Team" },
	{ value: "channels", label: "Channels" },
] as const
type Tab = (typeof tabs)[number]["value"]
const tabOf = (tab: string | null): Tab => tabs.find((t) => t.value === tab)?.value ?? "slas"

const Target = Schema.Literals(["firstReply", "nextReply", "resolution"])
type Target = typeof Target.Type
const targets: ReadonlyArray<{ readonly key: Target; readonly label: string }> = [
	{ key: "firstReply", label: "First reply" },
	{ key: "nextReply", label: "Next reply" },
	{ key: "resolution", label: "Resolution" },
]

const MacroDraft = Schema.Struct({ id: Schema.NullOr(Schema.String), name: Schema.String, body: Schema.String, status: Schema.String, tags: Schema.Array(Schema.String) })
type MacroDraft = typeof MacroDraft.Type
const blankMacro: MacroDraft = { id: null, name: "", body: "Hi {{customer.first_name}},\n\n\n\n{{agent.first_name}}", status: "keep", tags: [] }

const SettingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedTab: { tab: Schema.String },
	EditedSla: { priority: Priority, key: Target, hours: Schema.String },
	PressedSaveSla: { priority: Priority },
	OpenedMacro: { id: Schema.NullOr(Schema.String) },
	EditedMacro: { draft: MacroDraft },
	PressedSaveMacro: {},
	ClosedMacro: {},
	PressedDelete: {},
	PressedKeep: {},
	PressedConfirmDelete: {},
	Requested: { request: Schema.String, change: SettingsChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	slas: { gap: t.space.xxl },
	sla: { gap: t.space.md, padding: t.space.md },
	slaFields: { flexDirection: "row", gap: t.space.sm },
	slaField: { flex: 1, minWidth: 0 },
	slaFoot: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: t.space.md },
	error: { ...t.type.body, color: t.color.danger, flex: 1 },
	macro: { gap: t.space.xxs, paddingVertical: t.space.md, paddingHorizontal: t.space.md },
	pressed: { backgroundColor: t.color.hover },
	macroName: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg },
	macroBody: { ...t.type.body, color: t.color.muted },
	macroMeta: { ...t.type.meta, color: t.color.faint },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.md },
	form: { gap: t.space.lg },
	group: { gap: t.space.xs },
	groupLabel: { ...t.type.control, color: t.color.fg },
	formError: { ...t.type.body, color: t.color.danger },
} as const))

const hours = (minutes: number) => String(Math.round((minutes / 60) * 100) / 100)
const slaKey = (priority: string, key: string) => `${priority}:${key}`

export const SettingsScreen = Native.component({
	name: "HelpdeskSettings",
	props: Schema.Struct({ tab: Schema.NullOr(Schema.String), page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		outcome: Schema.NullOr(Outcome),
		/** SLA targets as typed, in hours, by priority and target */
		slas: Schema.Record(Schema.String, Schema.String),
		macro: Schema.NullOr(MacroDraft),
		deleting: Schema.Boolean,
	}),
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) }, tickets: { query: ListTickets, args: () => ({}) } },
}).make({
	init: () => ({ outcome: null, slas: {}, macro: null, deleting: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadDesk.make()),
		PickedTab: ($, { tab }) =>
			$.evolve({ outcome: null }).run(Router.replace(HelpdeskRoute, tab === "slas" ? HelpdeskRoute.Settings() : HelpdeskRoute.SettingsTab({ params: { tab } })).pipe(Command.asNoop)),
		EditedSla: ($, { priority, key, hours: value }) => $.evolve({ slas: (s) => ({ ...s, [slaKey(priority, key)]: value }), outcome: null }),
		PressedSaveSla: ($, { priority }) => {
			const policy = AsyncResult.getOrElse($.queries.settings, () => null)?.slas.find((p) => p.priority === priority)
			if (policy === undefined) return $.model
			const request = `sla:${priority}`
			const read = (key: Target) => {
				const typed = $.model.slas[slaKey(priority, key)]
				return typed === undefined ? policy[key] : Math.round(Number.parseFloat(typed.replace(",", ".")) * 60)
			}
			const change = { _tag: "SetSla" as const, priority, firstReply: read("firstReply"), nextReply: read("nextReply"), resolution: read("resolution") }
			if ([change.firstReply, change.nextReply, change.resolution].some((n) => !Number.isFinite(n))) {
				return $.evolve({ outcome: refused(request, "Targets are numbers of hours, such as 4 or 0.5.") })
			}
			return $.evolve({ outcome: pending(request) }).run(changed(request, change))
		},
		OpenedMacro: ($, { id }) => {
			const macro = id === null ? undefined : AsyncResult.getOrElse($.queries.settings, () => null)?.macros.find((m) => m.id === id)
			return $.evolve({
				outcome: null,
				deleting: false,
				macro: macro === undefined ? blankMacro : { id: macro.id, name: macro.name, body: macro.body, status: macro.status ?? "keep", tags: macro.tags },
			})
		},
		EditedMacro: ($, { draft }) => $.evolve({ macro: draft, outcome: null }),
		ClosedMacro: ($) => $.evolve({ macro: null, deleting: false }),
		PressedSaveMacro: ($) => {
			const m = $.model.macro
			if (m === null || pendingOf($.model.outcome, "macro")) return $.model
			const status = Schema.is(Status)(m.status) ? m.status : null
			return $.evolve({ outcome: pending("macro") }).run(changed("macro", { _tag: "SaveMacro", id: m.id, name: m.name, body: m.body, status, tags: m.tags }))
		},
		PressedDelete: ($) => $.evolve({ deleting: true }),
		PressedKeep: ($) => $.evolve({ deleting: false }),
		PressedConfirmDelete: ($) => {
			const id = $.model.macro?.id
			return id === undefined || id === null ? $.model : $.evolve({ outcome: pending("delete") }).run(changed("delete", { _tag: "DeleteMacro", id }))
		},
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		Settled: ($, { request }) =>
			request === "macro" || request === "delete"
				? $.evolve({ outcome: accepted(request), macro: null, deleting: false })
					.send(ToastProvider, showToast({ id: `macro-${request}`, title: request === "macro" ? "Macro saved" : "Macro deleted", variant: "success" }))
				: $.evolve({
					outcome: accepted(request),
					// a saved target shows what the service has, not what was typed
					slas: (s) => (request.startsWith("sla:") ? Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith(`${request.slice(4)}:`))) : s),
				}),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason), deleting: false }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const tab = tabOf(h.props.tab)
		const result = h.queries.settings
		const header = SegmentedControl(h, { value: tab, label: "Settings", fullWidth: true, options: tabs, onChange: (value) => SettingsMessage.PickedTab({ tab: value }) })
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(SettingsBody(h, { title: "Settings", titleInBar: true, page: h.props.page, children: [header,
				h.view.children(QueryView(h, result, { label: "Loading settings", retry: SettingsMessage.PressedRetry(), ready: () => null })),
			] }))
		}
		const settings = result.value
		const outcome = model.outcome
		const ask = (request: string, change: SettingsChange) => SettingsMessage.Requested({ request, change })
		const refusal = (request: string) => (outcome?._tag === "Refused" && outcome.request === request ? outcome.reason : null)

		if (tab === "slas") {
			return h.view.style(s.screen).children(SettingsBody(h, { title: "Settings", titleInBar: true, page: h.props.page, children: [header, h.view.style(s.slas).children(settings.slas.map((policy) => {
				const request = `sla:${policy.priority}`
				const changedAny = targets.some((t) => model.slas[slaKey(policy.priority, t.key)] !== undefined)
				const error = refusal(request)
				return h.view.key(policy.priority).children(SettingsSection(h, {
					title: priorityLabel(policy.priority),
					...(policy.priority === settings.slas[0]?.priority ? { description: "Hours until each reply is due. The queue counts down to the nearest one." } : {}),
					children: h.view.style(s.sla).children(
						h.view.style(s.slaFields).children(targets.map((t) =>
							h.view.key(t.key).style(s.slaField).children(TextField(h, {
								label: t.label,
								value: model.slas[slaKey(policy.priority, t.key)] ?? hours(policy[t.key]),
								keyboard: "decimal-pad",
								onChange: (value) => SettingsMessage.EditedSla({ priority: policy.priority, key: t.key, hours: value }),
								testID: `sla-${policy.priority}-${t.key}`,
							})))),
						(changedAny || error !== null) && h.view.style(s.slaFoot).children(
							error !== null && h.text.style(s.error).prop("role", "alert").children(error),
							Button(h, {
								label: "Save",
								size: "sm",
								tone: "primary",
								disabled: !changedAny,
								busy: pendingOf(outcome, request),
								onPress: SettingsMessage.PressedSaveSla({ priority: policy.priority }),
								testID: `sla-save-${policy.priority}`,
							}),
						),
					),
				}))
			}))] }))
		}

		if (tab === "macros") {
			const draft = model.macro
			const tags = knownTags(AsyncResult.getOrElse(h.queries.tickets, () => []), settings.macros)
			const formError = refusal("macro") ?? refusal("delete")
			return h.view.style(s.screen).children(
				SettingsBody(h, {
					title: "Settings",
					titleInBar: true,
					page: h.props.page,
					children: [
						header,
						SettingsSection(h, {
							title: "Macros",
							description: "Replies your team sends again and again. Variables fill in from the ticket.",
							aside: Button(h, { label: "New macro", size: "sm", tone: "primary", onPress: SettingsMessage.OpenedMacro({ id: null }), testID: "new-macro" }),
							card: "flush",
							children: settings.macros.length === 0
								? h.text.style(s.empty).children("No macros yet. Add the replies you write most.")
								: h.view.children(settings.macros.map((m, i) =>
									Pressable(h, { onPress: SettingsMessage.OpenedMacro({ id: m.id }), props: { ...pressFeedback(s.pressed) } })
										.key(m.id)
										.style(s.macro)
										.prop("role", "button")
										.prop("accessibilityLabel", `Edit ${m.name}`)
										.prop("testID", `macro-${m.id}`)
										.children(
											h.text.style(s.macroName).prop("numberOfLines", 1).children(m.name),
											h.text.style(s.macroBody).prop("numberOfLines", 1).children(m.body.replace(/\s+/gu, " ")),
											h.text.style(s.macroMeta).children([m.status === null ? "Keeps the status" : `Sets ${statusLabel(m.status)}`, ...(m.tags.length === 0 ? [] : [`tags ${m.tags.join(", ")}`])].join(" · ")),
											i < settings.macros.length - 1 && RowSeparator(h, { inset: themeOf(h).space.md }),
										))),
						}),
					],
				}),
				Sheet(h, {
					key: "macro",
					open: draft !== null,
					title: draft === null || draft.id === null ? "New macro" : `Edit ${draft.name}`,
					onOpenChange: (open) => (open ? undefined : SettingsMessage.ClosedMacro()),
					children: draft === null ? [] : [h.view.style(s.form).children(
						TextField(h, { key: "name", label: "Name", value: draft.name, placeholder: "Refund issued", returnKey: "next", onChange: (name) => SettingsMessage.EditedMacro({ draft: { ...draft, name } }), testID: "macro-name" }),
						TextField(h, { key: "body", label: "Reply", value: draft.body, multiline: true, description: "Markdown works.", onChange: (body) => SettingsMessage.EditedMacro({ draft: { ...draft, body } }), testID: "macro-body" }),
						h.view.key("vars").style(s.group).children(
							h.text.style(s.groupLabel).children("Add a variable"),
							ChipList(h, { label: "Variables" }, macroVariables.map((v) =>
								Chip(h, { label: `{{${v.name}}}`, onPress: SettingsMessage.EditedMacro({ draft: { ...draft, body: `${draft.body}{{${v.name}}}` } }) }).key(v.name))),
						),
						h.view.key("status").style(s.group).children(
							h.text.style(s.groupLabel).children("When the reply goes"),
							ChipList(h, { label: "When the reply goes" }, [{ value: "keep", label: "Keep the status" }, ...statuses.filter((st) => st.value !== "new").map((st) => ({ value: st.value, label: `Set ${st.label}` }))].map((o) =>
								Chip(h, { label: o.label, selected: draft.status === o.value, onPress: SettingsMessage.EditedMacro({ draft: { ...draft, status: o.value } }) }).key(o.value))),
						),
						TagInput(h, {
							key: "tags",
							props: { label: "Add tags", tags: draft.tags, suggestions: tags, placeholder: "Type a tag" },
							onEmit: { RequestedChange: ({ tags: next }) => SettingsMessage.EditedMacro({ draft: { ...draft, tags: next } }) },
						}),
						formError !== null && h.text.style(s.formError).prop("role", "alert").children(formError),
					)],
					footer: draft === null
						? []
						: model.deleting
							? [
								Button(h, { label: "Keep", emphasis: "ghost", onPress: SettingsMessage.PressedKeep() }),
								Button(h, { label: "Delete macro", tone: "danger", busy: pendingOf(outcome, "delete"), onPress: SettingsMessage.PressedConfirmDelete(), testID: "macro-confirm-delete" }),
							]
							: [
								...(draft.id === null ? [] : [Button(h, { label: "Delete", emphasis: "ghost", tone: "danger", onPress: SettingsMessage.PressedDelete(), testID: "macro-delete" })]),
								Button(h, { label: "Save macro", tone: "primary", busy: pendingOf(outcome, "macro"), busyLabel: "Saving…", onPress: SettingsMessage.PressedSaveMacro(), testID: "macro-save" }),
							],
				}),
			)
		}

		if (tab === "team") {
			const others = settings.team.filter((t) => t.id !== me.id).map((t) => t.id)
			return h.view.style(s.screen).children(SettingsBody(h, { title: "Settings", titleInBar: true, page: h.props.page, children: [header, SettingsSection(h, {
				title: "Team",
				description: `${settings.team.length} of 10 seats used.`,
				card: false,
				children: Members(h, {
					key: "members",
					props: {
						people: settings.team.map((t) => ({ id: t.id, name: t.name, kind: "person" as const, email: t.email, role: t.role })),
						roles: [
							{ value: "admin", label: "Admin", description: "Change SLAs, macros, channels and the team." },
							{ value: "agent", label: "Agent", description: "Answer and change tickets." },
						],
						me: me.id,
						editable: others,
						removable: others,
						invitations: settings.invitations,
						invite: { roles: ["agent", "admin"], note: "An invitation link works once, for 7 days.", resend: false },
						invitation: outcome?._tag === "Accepted" && outcome.request === "invite" ? Redacted.make("https://fernhill.example/join/support-8Kq2") : null,
						...(outcome === null ? {} : { outcome }),
					},
					onEmit: only({
						RequestedInvite: ({ email, role }) => ask("invite", { _tag: "Invite", email, role }),
						RequestedRole: ({ person, role }) => ask(person, { _tag: "SetRole", person, role }),
						RequestedRemove: ({ person }) => ask(person, { _tag: "RemoveMember", person }),
						RequestedRevoke: ({ invitation }) => ask(invitation, { _tag: "RevokeInvitation", id: invitation }),
					}),
				}),
			})] }))
		}

		return h.view.style(s.screen).children(SettingsBody(h, { title: "Settings", titleInBar: true, page: h.props.page, children: [header, SettingsSection(h, {
			title: "Channels",
			description: "Where customers can reach you. Each one opens tickets in the same queue.",
			children: SettingList(h, {
				key: "channels",
				props: {
					label: "Channels",
					items: settings.channels.map((c) => ({
						id: c.id,
						label: c.label,
						description: `${c.description} ${c.address}.`,
						on: c.on,
						...(outcome !== null && outcome.request === c.id ? { outcome } : {}),
					})),
				},
				onEmit: only({ RequestedSwitch: ({ id, on }) => ask(id, { _tag: "SetChannel", id, on }) }),
			}),
		})] }))
	},
})

const pendingOf = (outcome: Outcome | null, request: string) => outcome?._tag === "Pending" && outcome.request === request

/** A change, answering its request once settled. */
const changed = (request: string, change: SettingsChange) =>
	ChangeSettings.make({ change }).pipe(Command.match({
		onSuccess: () => SettingsMessage.Settled({ request }),
		onFailure: (error) => SettingsMessage.Refused({ request, reason: error.reason }),
	}))
