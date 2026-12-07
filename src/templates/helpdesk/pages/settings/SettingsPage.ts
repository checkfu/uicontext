import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { TeamSettings } from "../../../../blocks/saas/TeamSettings.ts"
import { Button } from "../../../../Button.ts"
import { Dialog, DialogBody } from "../../../../Dialog.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { FormField, Input, Select, Textarea } from "../../../../FormControls.ts"
import { SettingList } from "../../../../SettingList.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Tabs } from "../../../../Tabs.ts"
import { sx } from "../../../../Sx.ts"
import { TagInput } from "../../../../TagInput.ts"
import { color, corner, font, space, stroke, weight, family } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { HelpdeskTag, knownTags, macroVariables, me, Priority, priorityLabel, type Settings, Status, statusLabel, statuses } from "../../domain/Helpdesk.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListTickets } from "../../queries/ListTickets.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { HelpdeskRoute, SIDEBAR } from "../../routes.ts"
import { Helpdesk, HelpdeskLive, SettingsChange } from "../../services/Helpdesk.ts"
import { RowMenu } from "../../../shared/RowMenu.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/settings` and `/settings/:tab`: the SLA targets each priority runs against, the macros agents
// reply with, the team, and the channels customers write in on. Each tab is a block or a plain form;
// this page wires their requests to the service and passes back how each settled.

const Tab = Schema.Literals(["slas", "macros", "team", "channels"])
type Tab = typeof Tab.Type

const MacroDraft = Schema.Struct({ id: Schema.NullOr(Schema.String), name: Schema.String, body: Schema.String, status: Schema.String, tags: Schema.Array(Schema.String) })
type MacroDraft = typeof MacroDraft.Type

const SettingsPageMessage = UiSchema.TaggedEnum({
	SelectedTab: { tab: Schema.String },
	EditedSla: { priority: Priority, key: Schema.Literals(["firstReply", "nextReply", "resolution"]), hours: Schema.String },
	SubmittedSla: { priority: Priority },
	OpenedMacro: { id: Schema.NullOr(Schema.String) },
	EditedMacro: { draft: MacroDraft },
	InsertedVariable: { name: Schema.String },
	SubmittedMacro: {},
	ClosedMacro: {},
	RequestedDeleteMacro: { id: Schema.String },
	ConfirmedDeleteMacro: {},
	ClosedDelete: {},
	RequestedChannel: { id: Schema.String, on: Schema.Boolean },
	RequestedInvite: { email: Schema.String, role: Schema.String },
	RequestedRole: { person: Schema.String, role: Schema.String },
	RequestedRemove: { person: Schema.String },
	RequestedRevokeInvitation: { invitation: Schema.String },
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

export class ChangeSettings extends Command.Service<ChangeSettings>()("helpdesk/ChangeSettings", {
	args: { request: Schema.String, change: SettingsChange },
	success: SettingsPageMessage,
	mode: "queue",
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ request, change }) =>
		desk.changeSettings(change).pipe(Effect.match({
			onSuccess: () => SettingsPageMessage.SucceededChange({ request }),
			onFailure: ({ reason }) => SettingsPageMessage.FailedChange({ request, reason }),
		}))))
}

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.lg, alignContent: "start", width: "100%", maxWidth: 920, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, [narrow]: space.md } },
	card: { display: "grid", minWidth: 0, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, overflow: "hidden" },
	slaRow: { display: "grid", gridTemplateColumns: { default: "7rem repeat(3, minmax(0, 1fr)) auto", [narrow]: "repeat(3, minmax(0, 1fr))" }, alignItems: "end", gap: space.md,
		paddingBlock: space.md, paddingInline: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	slaName: { fontWeight: weight.semibold, fontSize: font.sm, alignSelf: "center", gridColumnStart: { default: "auto", [narrow]: "1" }, gridColumnEnd: { default: "auto", [narrow]: "-1" } },
	slaField: { display: "grid", gap: space.xxs, minWidth: 0 },
	slaLabel: { color: color.muted, fontSize: font.xs },
	slaInput: { fontVariantNumeric: "tabular-nums" },
	slaSave: { gridColumnStart: { default: "auto", [narrow]: "1" }, gridColumnEnd: { default: "auto", [narrow]: "-1" }, justifySelf: { default: "end", [narrow]: "start" } },
	error: { margin: 0, color: color.danger, fontSize: font.sm, gridColumnStart: "1", gridColumnEnd: "-1" },
	macro: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: space.md, paddingBlock: space.md, paddingInline: space.lg,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	macroText: { display: "grid", gap: space.xxs, minWidth: 0 },
	macroName: { margin: 0, fontWeight: weight.semibold, fontSize: font.sm },
	macroBody: { margin: 0, color: color.muted, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	macroMeta: { margin: 0, color: color.faint, fontSize: font.xs },
	macroActions: { display: "flex", gap: space.xs },
	form: { display: "grid", gap: space.lg },
	body2: { minBlockSize: 180, resize: "vertical", lineHeight: 1.55 },
	vars: { display: "flex", flexWrap: "wrap", gap: space.xs },
	var: { fontFamily: family.mono, fontSize: font.xs },
	empty: { padding: space.xl, margin: 0, color: color.muted, fontSize: font.sm },
})

const SettingsPageModel = Schema.Struct({
	outcome: Schema.NullOr(Outcome),
	/** SLA targets as typed, in hours, by priority and target */
	slas: Schema.Record(Schema.String, Schema.String),
	macro: Schema.NullOr(MacroDraft),
	deleting: Schema.NullOr(Schema.String),
	seq: Schema.Number,
})
type SettingsPageModel = typeof SettingsPageModel.Type

const SettingsAgent = Agent.contract({
	component: "SettingsPage",
	message: SettingsPageMessage,
	id: () => "helpdesk-settings",
	label: () => "Settings",
	snapshot: { schema: Schema.Struct({ tab: Schema.String }), from: (_model: SettingsPageModel, props: { readonly tab: string }) => ({ tab: props.tab }) },
	actions: {
		SelectedTab: { description: "Show slas, macros, team or channels" },
		EditedSla: { description: "Type an SLA target in hours for a priority: firstReply, nextReply or resolution; then SubmittedSla" },
		SubmittedSla: { description: "Save the typed SLA targets for a priority" },
		RequestedChannel: { description: "Turn a channel (email, chat or form) on or off" },
		RequestedInvite: { description: "Invite someone to the support team by email, as agent or admin" },
	},
})

const hours = (minutes: number) => String(Math.round((minutes / 60) * 100) / 100)
const slaKey = (priority: string, key: string) => `${priority}:${key}`
const blankMacro: MacroDraft = { id: null, name: "", body: "Hi {{customer.first_name}},\n\n\n\n{{agent.first_name}}", status: "keep", tags: [] }

export const SettingsPageNoDeps = Html.component({
	name: "SettingsPage",
	props: Schema.Struct({ tab: Schema.String }),
	model: SettingsPageModel,
	message: SettingsPageMessage,
	reads: { locale: localeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) }, tickets: { query: ListTickets, args: () => ({}) } },
	restore: (model) => ({ ...model, outcome: null, macro: null, deleting: null }),
}).make({
	init: () => ({ outcome: null, slas: {}, macro: null, deleting: null, seq: 0 }),
	subscriptions: ($) => [SettingsAgent($)],
	update: {
		SelectedTab: ($, { tab }) => $.run(Router.push(HelpdeskRoute, settingsRoute(tab)).pipe(Command.asNoop)),
		EditedSla: ($, { priority, key, hours: value }) => $.evolve({ slas: (s) => ({ ...s, [slaKey(priority, key)]: value }), outcome: null }),
		SubmittedSla: ($, { priority }) => {
			const settings = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value : undefined
			const policy = settings?.slas.find((p) => p.priority === priority)
			if (policy === undefined) return $.model
			const read = (key: "firstReply" | "nextReply" | "resolution") => {
				const typed = $.model.slas[slaKey(priority, key)]
				return typed === undefined ? policy[key] : Math.round(Number.parseFloat(typed) * 60)
			}
			const change = { _tag: "SetSla" as const, priority, firstReply: read("firstReply"), nextReply: read("nextReply"), resolution: read("resolution") }
			if ([change.firstReply, change.nextReply, change.resolution].some((n) => !Number.isFinite(n))) {
				return $.evolve({ outcome: refused(`sla:${priority}`, "Targets are numbers of hours, such as 4 or 0.5.") })
			}
			return $.evolve({ outcome: pending(`sla:${priority}`) }).run(ChangeSettings.make({ request: `sla:${priority}`, change }).pipe(Command.afterRefetch("3 seconds")))
		},
		OpenedMacro: ($, { id }) => {
			const macro = id === null ? undefined : (AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value.macros.find((m) => m.id === id) : undefined)
			return $.evolve({ outcome: null, macro: macro === undefined ? blankMacro : { id: macro.id, name: macro.name, body: macro.body, status: macro.status ?? "keep", tags: macro.tags } })
		},
		EditedMacro: ($, { draft }) => $.evolve({ macro: draft, outcome: null }),
		InsertedVariable: ($, { name }) => $.evolve({ macro: (m) => (m === null ? null : { ...m, body: `${m.body}{{${name}}}` }) }),
		ClosedMacro: ($) => $.evolve({ macro: null }),
		SubmittedMacro: ($) => {
			const m = $.model.macro
			if (m === null) return $.model
			const status = Schema.is(Status)(m.status) ? m.status : null
			return $.evolve({ outcome: pending("macro") }).run(ChangeSettings.make({ request: "macro", change: { _tag: "SaveMacro", id: m.id, name: m.name, body: m.body, status, tags: m.tags } }).pipe(Command.afterRefetch("3 seconds")))
		},
		RequestedDeleteMacro: ($, { id }) => $.evolve({ deleting: id }),
		ClosedDelete: ($) => $.evolve({ deleting: null }),
		ConfirmedDeleteMacro: ($) => {
			const id = $.model.deleting
			return id === null ? $.model : $.evolve({ deleting: null }).run(ChangeSettings.make({ request: `delete:${id}`, change: { _tag: "DeleteMacro", id } }).pipe(Command.afterRefetch("3 seconds")))
		},
		RequestedChannel: ($, { id, on }) => $.evolve({ outcome: pending(`channel:${id}`) }).run(ChangeSettings.make({ request: `channel:${id}`, change: { _tag: "SetChannel", id, on } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedInvite: ($, { email, role }) => $.evolve({ outcome: pending("invite") }).run(ChangeSettings.make({ request: "invite", change: { _tag: "Invite", email, role } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedRole: ($, { person, role }) => $.evolve({ outcome: pending(person) }).run(ChangeSettings.make({ request: person, change: { _tag: "SetRole", person, role } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedRemove: ($, { person }) => $.evolve({ outcome: pending(person) }).run(ChangeSettings.make({ request: person, change: { _tag: "RemoveMember", person } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedRevokeInvitation: ($, { invitation }) => $.run(ChangeSettings.make({ request: `revoke:${invitation}`, change: { _tag: "RevokeInvitation", id: invitation } }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededChange: ($, { request }) => $.evolve({
			outcome: accepted(request),
			macro: (m) => (request === "macro" ? null : m),
			// a saved target shows what the service has, not what was typed
			slas: (s) => (request.startsWith("sla:") ? Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith(`${request.slice(4)}:`))) : s),
		}),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadDesk.make()),
	},
	view: (h, model) => {
		const tab: Tab = Schema.is(Tab)(h.props.tab) ? h.props.tab : "slas"
		const result = h.queries.settings
		const panel = (value: Tab) => QueryView(h, result, {
			label: "Loading settings",
			fill: true,
			loading: () => SkeletonList(h, { label: "Loading settings", shape: "rows", count: 5 }),
			copy: { Unreachable: "Couldn’t load settings." },
			retry: SettingsPageMessage.ClickedRetry(),
			ready: (s) => {
				switch (value) {
					case "slas": return SlaPanel(h, s, model)
					case "macros": return MacroPanel(h, s, model, knownTags(AsyncResult.getOrElse(h.queries.tickets, () => []), s.macros))
					case "team": return TeamSettings(h, {
						props: {
							people: s.team.map((t) => ({ id: t.id, name: t.name, kind: "person" as const, email: t.email, role: t.role })),
							roles: [
								{ value: "admin", label: "Admin", description: "Change SLAs, macros, channels and the team." },
								{ value: "agent", label: "Agent", description: "Answer and change tickets." },
							],
							me: me.id,
							editable: s.team.filter((t) => t.id !== me.id).map((t) => t.id),
							removable: s.team.filter((t) => t.id !== me.id).map((t) => t.id),
							invitations: s.invitations,
							inviteRoles: ["agent", "admin"],
							seats: { used: s.team.length, limit: 10 },
							invitation: model.outcome?._tag === "Accepted" && model.outcome.request === "invite" ? Redacted.make("https://fernhill.example/join/support-8Kq2") : null,
							outcome: model.outcome,
						},
						onEmit: only({
							RequestedInvite: ({ email, role }) => SettingsPageMessage.RequestedInvite({ email, role }),
							RequestedRole: ({ person, role }) => SettingsPageMessage.RequestedRole({ person, role }),
							RequestedRemove: ({ person }) => SettingsPageMessage.RequestedRemove({ person }),
							RequestedRevoke: ({ invitation }) => SettingsPageMessage.RequestedRevokeInvitation({ invitation }),
						}),
					})
					case "channels": return SettingsSection(h, {
						title: "Channels",
						description: "Where customers can reach you. Each one opens tickets in the same queue.",
						children: [SettingList(h, {
							key: "channels",
							props: {
								label: "Channels",
								agentId: "helpdesk-channels",
								items: s.channels.map((c) => ({
									id: c.id, label: c.label, description: `${c.description} ${c.address}.`, on: c.on,
									...(model.outcome !== null && model.outcome.request === `channel:${c.id}` ? { outcome: { ...model.outcome, request: c.id } } : {}),
								})),
							},
							onEmit: only({ RequestedSwitch: ({ id, on }) => SettingsPageMessage.RequestedChannel({ id, on }) }),
						})],
					})
				}
			},
		})
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Settings" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(Tabs(h, {
				label: "Settings",
				value: tab,
				items: [{ value: "slas", label: "SLAs" }, { value: "macros", label: "Macros" }, { value: "team", label: "Team" }, { value: "channels", label: "Channels" }],
				onChange: (tab) => SettingsPageMessage.SelectedTab({ tab }),
				panel,
			}))),
		)
	},
})

type H = Html.H<typeof SettingsPageMessage.Type>

const SlaPanel = (h: H, s: Settings, model: SettingsPageModel) => SettingsSection(h, {
	title: "SLA targets",
	card: false,
	description: "How soon each priority gets a first reply, a reply after the customer writes again, and an answer. The queue counts down to the nearest one, and turns red once it’s missed.",
	children: [h.div.attrs(sx(styles.card)).children(s.slas.map((policy) => {
		const request = `sla:${policy.priority}`
		const field = (key: "firstReply" | "nextReply" | "resolution", label: string) => {
			const typed = model.slas[slaKey(policy.priority, key)]
			return h.label.key(key).attrs(sx(styles.slaField)).children(
				h.span.attrs(sx(styles.slaLabel)).children(`${label}, hours`),
				Input(h, { style: styles.slaInput }).attrs({ type: "number", min: "0.25", step: "0.25", inputmode: "decimal", "aria-label": `${priorityLabel(policy.priority)}: ${label}, in hours` })
					.value(typed ?? hours(policy[key]))
					.on("input", ({ value }) => SettingsPageMessage.EditedSla({ priority: policy.priority, key, hours: value })),
			)
		}
		const changed = ["firstReply", "nextReply", "resolution"].some((k) => model.slas[slaKey(policy.priority, k)] !== undefined)
		const busy = model.outcome?._tag === "Pending" && model.outcome.request === request
		return h.form.key(policy.priority).attrs({ novalidate: "", "aria-label": `${priorityLabel(policy.priority)} priority`, ...sx(styles.slaRow) })
			.on("submit", SettingsPageMessage.SubmittedSla({ priority: policy.priority }), { preventDefault: true })
			.children(
				h.span.attrs(sx(styles.slaName)).children(priorityLabel(policy.priority)),
				field("firstReply", "First reply"),
				field("nextReply", "Next reply"),
				field("resolution", "Resolution"),
				h.div.attrs(sx(styles.slaSave)).children(Button(h, { size: "sm", tone: changed ? "primary" : "neutral" }).attrs({ type: "submit", disabled: !changed || busy ? "" : undefined, "aria-busy": busy ? "true" : undefined }).children("Save")),
				model.outcome?._tag === "Refused" && model.outcome.request === request && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.outcome.reason),
			)
	}))],
})

const MacroPanel = (h: H, s: Settings, model: SettingsPageModel, tags: ReadonlyArray<string>) => {
	const draft = model.macro
	const deleting = s.macros.find((m) => m.id === model.deleting)
	return [
		SettingsSection(h, {
			title: "Macros",
			card: false,
			description: "Replies your team sends again and again. Variables fill in from the ticket, and a macro can set the status and add tags when the reply goes.",
			aside: [Button(h, { size: "sm", tone: "primary" }).on("click", SettingsPageMessage.OpenedMacro({ id: null })).children("New macro")],
			children: [h.div.attrs(sx(styles.card)).children(s.macros.length === 0
				? h.p.attrs(sx(styles.empty)).children("No macros yet. Add the replies you write most.")
				: s.macros.map((m) => h.div.key(m.id).attrs(sx(styles.macro)).children(
					h.div.attrs(sx(styles.macroText)).children(
						h.p.attrs(sx(styles.macroName)).children(m.name),
						h.p.attrs(sx(styles.macroBody)).children(m.body.replace(/\s+/gu, " ")),
						h.p.attrs(sx(styles.macroMeta)).children([m.status === null ? "Keeps the status" : `Sets ${statusLabel(m.status)}`, ...(m.tags.length === 0 ? [] : [`tags ${m.tags.join(", ")}`])].join(" · ")),
					),
					h.div.attrs(sx(styles.macroActions)).children(
						Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Edit ${m.name}` }).on("click", SettingsPageMessage.OpenedMacro({ id: m.id })).children("Edit"),
						RowMenu(h, { key: `menu-${m.id}`, label: `More for ${m.name}`, items: [{ value: "delete", label: "Delete", tone: "danger" }], picked: () => SettingsPageMessage.RequestedDeleteMacro({ id: m.id }) }),
					),
				)))],
		}),
		Dialog(h, {
			key: "macro",
			open: draft !== null,
			title: draft === null || draft.id === null ? "New macro" : `Edit ${draft.name}`,
			onSubmit: SettingsPageMessage.SubmittedMacro(),
			size: "md",
			onOpenChange: () => SettingsPageMessage.ClosedMacro(),
			children: draft === null ? [] : [DialogBody(h, [h.div.attrs(sx(styles.form)).children(
					FormField(h, { id: "macro-name", label: "Name" }, (attrs) => Input(h).attrs({ ...attrs, autocomplete: "off", placeholder: "Refund issued" }).value(draft.name)
						.on("input", ({ value }) => SettingsPageMessage.EditedMacro({ draft: { ...draft, name: value } }))),
					FormField(h, { id: "macro-body", label: "Reply", description: "Markdown works. Click a variable to add it." }, (attrs) => Textarea(h, { style: styles.body2 }).attrs({ ...attrs, rows: "8" }).value(draft.body)
						.on("input", ({ value }) => SettingsPageMessage.EditedMacro({ draft: { ...draft, body: value } }))),
					h.div.attrs({ role: "group", "aria-label": "Variables", ...sx(styles.vars) }).children(macroVariables.map((v) =>
						Button(h, { size: "sm", emphasis: "ghost", style: styles.var }).key(v.name).attrs({ type: "button", title: v.description }).on("click", SettingsPageMessage.InsertedVariable({ name: v.name })).children(`{{${v.name}}}`))),
					FormField(h, { id: "macro-status", label: "When the reply goes" }, (attrs) => Select(h).attrs(attrs).value(draft.status)
						.on("change", ({ value }) => SettingsPageMessage.EditedMacro({ draft: { ...draft, status: value } }))
						.children(h.option.attrs({ value: "keep" }).children("Keep the status"), ...statuses.filter((st) => st.value !== "new").map((st) => h.option.key(st.value).attrs({ value: st.value }).children(`Set ${st.label}`)))),
					TagInput(h, { key: "macro-tags", props: { label: "Add tags", tags: draft.tags, suggestions: tags, placeholder: "Type a tag, then Enter" },
						onEmit: { RequestedChange: ({ tags: next }) => SettingsPageMessage.EditedMacro({ draft: { ...draft, tags: next } }) } }),
					model.outcome?._tag === "Refused" && model.outcome.request === "macro" && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.outcome.reason),
				)])],
				footer: [
					Button(h).attrs({ type: "button" }).on("click", SettingsPageMessage.ClosedMacro()).children("Cancel"),
					Button(h, { tone: "primary" }).attrs({ type: "submit", "aria-busy": model.outcome?._tag === "Pending" && model.outcome.request === "macro" ? "true" : undefined }).children("Save macro"),
				],
		}),
		Dialog(h, {
			key: "delete-macro",
			open: deleting !== undefined,
			alert: true,
			title: `Delete ${deleting?.name ?? "macro"}?`,
			description: "Replies already sent keep their words. Nobody can use the macro after this.",
			size: "sm",
			onOpenChange: () => SettingsPageMessage.ClosedDelete(),
			children: [],
			footer: [
				Button(h).attrs({ type: "button" }).on("click", SettingsPageMessage.ClosedDelete()).children("Cancel"),
				Button(h, { tone: "danger" }).attrs({ type: "button" }).on("click", SettingsPageMessage.ConfirmedDeleteMacro()).children("Delete macro"),
			],
		}),
	]
}

const settingsRoute = (tab: string) => (tab === "slas" ? HelpdeskRoute.Settings() : HelpdeskRoute.SettingsTab({ params: { tab } }))

export const SettingsPage = SettingsPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ListTickets.layer, ChangeSettings.layer).pipe(Layer.provide(HelpdeskLive))))
