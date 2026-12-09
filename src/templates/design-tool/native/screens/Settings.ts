import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { isConnected } from "../../../../Connect.core.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { accepted, Outcome, pending, refused, refusalOf } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Appearance } from "../../../../native/Appearance.ts"
import { AuditLog } from "../../../../native/AuditLog.ts"
import { Button } from "../../../../native/Button.ts"
import { ClientGrants } from "../../../../native/ClientGrants.ts"
import { ConnectorCatalog } from "../../../../native/Connect.ts"
import { EventTriggers } from "../../../../native/EventTriggers.ts"
import { TriggerRequest } from "../../../../domain/EventTrigger.ts"
import { GrantRequest } from "../../../../domain/ClientGrant.ts"
import { GroupedList, GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import { Members } from "../../../../native/Members.ts"
import { Meter } from "../../../../native/Meter.ts"
import { NumberInput } from "../../../../native/NumberInput.ts"
import { LargeTitle, PageProp } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { StatusBadge } from "../../../../native/StatusBadge.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { type AdminChange, atLimit, CLIENT_URL, hookApps, pollSources, reachHint, standingGrants, type DesignSettings, heldOf, inviteRoles, isAdmin, isSettingsTab, roles, runTokens, runWords, SettingsChange, type SettingsTab, settingsTabs } from "../../domain/Settings.ts"
import { AddTrigger, ChangeSettings, GetSettings, MakeGrant, ReloadSettings } from "../../queries/Settings.ts"
import { DesignRoute } from "../../routes.ts"

// The team's settings on a phone: a grouped list of the six parts, each opening on top of it, as
// the browser's tabs. The parts are the kit's native pieces; this screen passes their requests to
// the service and hands back how each settled.

const SettingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedTab: { tab: Schema.String },
	Requested: { request: Schema.String, change: SettingsChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	ChangedLimit: { limit: Schema.Number },
	RequestedGrant: { request: GrantRequest },
	Made: { client: Schema.String, token: Schema.String },
	DismissedToken: {},
	RequestedTrigger: { request: TriggerRequest },
	AddedTrigger: { label: Schema.String, secret: Schema.NullOr(Schema.String) },
	DismissedSecret: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	grouped: { backgroundColor: t.color.grouped },
	limit: { gap: t.space.md },
	note: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	run: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	runText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	what: { ...t.type.body, color: t.color.fg },
	end: { alignItems: "flex-end", gap: t.space.xxs },
} as const))

const changed = (request: string, change: SettingsChange, at: string) =>
	ChangeSettings.make({ change, at }).pipe(Command.match({
		onSuccess: () => SettingsMessage.Settled({ request }),
		onFailure: ({ reason }) => SettingsMessage.Refused({ request, reason }),
	}))

const icons = { members: "people", appearance: "sun", apps: "plug", clients: "bot", triggers: "flow", activity: "activity", spend: "chart" } as const

/** What each part's row says at its end: "6 people", "3 connected". */
const valueOf = (w: DesignSettings, tab: SettingsTab, now: string): string => {
	switch (tab) {
		case "members": return `${w.members.length}`
		case "appearance": return w.personal.scheme === "workspace" ? "Team’s" : w.personal.scheme === "system" ? "System" : w.personal.scheme === "dark" ? "Dark" : "Light"
		case "apps": return `${w.apps.filter((a) => isConnected(a.status)).length} connected`
		case "clients": return `${standingGrants(w, now).length} allowed`
		case "triggers": return `${w.triggers.filter((x) => x.stage === "listening").length} listening`
		case "activity": return ""
		case "spend": return w.spend.limit === null ? "No limit" : `${Math.round((w.spend.used / w.spend.limit) * 100)}%`
	}
}

export const SettingsScreen = Native.component({
	name: "DesignSettings",
	/** `tab` null: the list of parts; otherwise that part */
	props: Schema.Struct({ tab: Schema.NullOr(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		outcome: Schema.NullOr(Outcome), limit: Schema.NullOr(Schema.Number),
		// the token of the grant just made, until Done: never kept anywhere else
		made: Schema.NullOr(Schema.Struct({ client: Schema.String, token: Schema.Redacted(Schema.String) })),
		// a new hook's secret, until Done
		secret: Schema.NullOr(Schema.Struct({ label: Schema.String, secret: Schema.Redacted(Schema.String) })),
	}),
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ outcome: null, limit: null, made: null, secret: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadSettings.make()),
		PressedTab: ($, { tab }) => $.run(Router.push(DesignRoute, DesignRoute.SettingsTab({ params: { tab } })).pipe(Command.asNoop)),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change, $.props.now)),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request), ...(request === "limit" ? { limit: null } : {}) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ChangedLimit: ($, { limit }) => $.evolve({ limit, outcome: null }),
		RequestedGrant: ($, { request }) => $.evolve({ outcome: pending("make") }).run(MakeGrant.make({ request, at: $.props.now }).pipe(Command.match({
			onSuccess: ({ token }) => SettingsMessage.Made({ client: request.client, token }),
			onFailure: ({ reason }) => SettingsMessage.Refused({ request: "make", reason }),
		}))),
		Made: ($, { client, token }) => $.evolve({ outcome: null, made: { client, token: Redacted.make(token) } }),
		DismissedToken: ($) => $.evolve({ made: null }),
		RequestedTrigger: ($, { request }) => $.evolve({ outcome: pending("add") }).run(AddTrigger.make({ request, at: $.props.now }).pipe(Command.match({
			onSuccess: ({ secret }) => SettingsMessage.AddedTrigger({ label: request.label, secret }),
			onFailure: ({ reason }) => SettingsMessage.Refused({ request: "add", reason }),
		}))),
		AddedTrigger: ($, { label, secret }) => $.evolve({ outcome: null, secret: secret === null ? null : { label, secret: Redacted.make(secret) } }),
		DismissedSecret: ($) => $.evolve({ secret: null }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.settings
		const asked = h.props.tab
		const tab: SettingsTab | null = asked === null ? null : isSettingsTab(asked) ? asked : "members"
		const title = tab === null ? "Settings" : settingsTabs.find((t) => t.value === tab)!.label
		if (!AsyncResult.isSuccess(result)) {
			if (tab === null) return h.view.style({ ...s.screen, ...s.grouped }).prop("testID", "settings").children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading settings", fill: true, retry: SettingsMessage.PressedRetry(), ready: () => null }))
			return h.view.style(s.screen).prop("testID", "settings").children(SettingsBody(h, { title, titleInBar: true, children:
				h.view.children(QueryView(h, result, { label: "Loading settings", retry: SettingsMessage.PressedRetry(), ready: () => null })),
			}))
		}
		const w = result.value
		const me = w.me
		const manager = isAdmin(w, me)
		const outcome = model.outcome
		const ask = (request: string, change: SettingsChange) => SettingsMessage.Requested({ request, change })
		const admin = (request: string, change: AdminChange) => ask(request, { _tag: "Admin", change })
		const connection = (id: string, connected: boolean) => ask(id, { _tag: "Connection", id, connected })
		if (tab === null) {
			return h.view.style({ ...s.screen, ...s.grouped }).prop("testID", "settings").children(GroupedList(h, { label: "Settings", page: h.props.page, children: [
				GroupedSection(h, { key: "team", title: "Team", icons: true, rows: settingsTabs.slice(0, 2).map((t) => GroupedRow(h, { key: t.value, label: t.label, icon: icons[t.value], value: valueOf(w, t.value, h.props.now), onPress: SettingsMessage.PressedTab({ tab: t.value }), role: "link", testID: `settings-${t.value}` })) }),
				GroupedSection(h, { key: "agents", title: "Agents", icons: true, rows: settingsTabs.slice(2).map((t) => GroupedRow(h, { key: t.value, label: t.label, icon: icons[t.value], value: valueOf(w, t.value, h.props.now), onPress: SettingsMessage.PressedTab({ tab: t.value }), role: "link", testID: `settings-${t.value}` })) }),
			] }))
		}
		const lead = settingsTabs.find((t) => t.value === tab)!.hint
		const content = (() => {
			switch (tab) {
				case "members": {
					const others = manager ? w.members.filter((m) => m.id !== me).map((m) => m.id) : []
					return Members(h, {
						key: "members",
						props: {
							people: w.members, roles, me, editable: others, removable: others, suspendable: others, invitations: w.invitations,
							...(manager ? { invite: { roles: inviteRoles, note: "An invitation link works once, for 7 days." } } : { readOnly: "Only owners and admins can change who’s here." }),
							invitation: outcome?._tag === "Accepted" && outcome.request === "invite" ? Redacted.make("https://design.example.com/join/7Hq2-m4Lx") : null,
							removeNote: "Their files stay with the team.",
							...(outcome === null ? {} : { outcome }),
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
					})
				}
				case "appearance":
					return Appearance(h, {
						key: "appearance",
						props: { workspace: w.appearance, personal: w.personal, ...(outcome === null ? {} : { outcome }), ...(manager ? {} : { readOnly: "Only owners and admins can change this." }) },
						onEmit: {
							RequestedWorkspace: ({ appearance }) => admin("workspace", { _tag: "Appearance", appearance }),
							RequestedPersonal: ({ personal }) => admin("personal", { _tag: "PersonalAppearance", personal }),
						},
					})
				case "clients":
					return ClientGrants(h, {
						key: "grants",
						props: {
							grants: w.grants, now: h.props.now, appName: "Design", url: CLIENT_URL, made: model.made, reachHint,
							outcome: outcome !== null && (outcome.request === "make" || w.grants.some((g) => g.id === outcome.request)) ? outcome : null,
						},
						onEmit: only({
							RequestedGrant: ({ request }) => SettingsMessage.RequestedGrant({ request }),
							RequestedRevoke: ({ id }) => ask(id, { _tag: "RevokeGrant", id }),
							RequestedDismiss: () => SettingsMessage.DismissedToken(),
						}),
					})
				case "apps":
					return ConnectorCatalog(h, {
						key: tab,
						props: { label: title, connectors: w.apps, layout: "row" },
						onEmit: only({
							RequestedConnect: ({ id }) => connection(id, true),
							RequestedReconnect: ({ id }) => connection(id, true),
							RequestedDisconnect: ({ id }) => connection(id, false),
						}),
					})
				case "triggers":
					return EventTriggers(h, {
						key: "triggers",
						props: {
							triggers: w.triggers, events: w.triggerEvents, apps: hookApps, sources: pollSources(w), now: h.props.now, made: model.secret,
							outcome: outcome !== null && (outcome.request === "add" || w.triggers.some((x) => x.id === outcome.request)) ? outcome : null,
						},
						onEmit: only({
							RequestedTrigger: ({ request }) => SettingsMessage.RequestedTrigger({ request }),
							RequestedAction: ({ id, action }) => ask(id, { _tag: "Trigger", id, action }),
							RequestedDismiss: () => SettingsMessage.DismissedSecret(),
						}),
					})
				case "activity":
					return AuditLog(h, { label: "Activity", entries: w.activity, emptyTitle: "Nothing yet", emptyHint: "When an AI client reads or edits a file for you, it shows here.", testID: "activity" })
				case "spend": {
					const limit = model.limit ?? w.spend.limit ?? 1_000_000
					const saving = outcome?._tag === "Pending"
					const why = refusalOf(outcome)
					return [
						SettingsSection(h, { title: "This month", card: "padded", children: h.view.style(s.limit).children(
							Meter(h, {
								label: "Agent tokens",
								value: w.spend.used,
								max: w.spend.limit ?? Math.max(w.spend.used, 1),
								valueText: w.spend.limit === null ? `${formatNumber(w.spend.used, "en-US")} tokens · no limit` : `${formatNumber(w.spend.used, "en-US")} of ${formatNumber(w.spend.limit, "en-US")} tokens`,
							}),
							h.text.style(s.note).children(`${formatNumber(heldOf(w.spend), "en-US")} held by runs going. Resets Dec 1. ${atLimit}`),
							manager
								? [
									NumberInput(h, { key: "limit", label: "Monthly limit", value: limit, min: 0, step: 100_000, onChange: (next) => SettingsMessage.ChangedLimit({ limit: next ?? 0 }) }),
									Button(h, { label: "Save limit", tone: "primary", busy: saving, disabled: model.limit === null || model.limit === w.spend.limit, onPress: ask("limit", { _tag: "Limit", limit }), testID: "save-limit" }),
								]
								: h.text.style(s.note).children("Only owners and admins set the limit."),
							why !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(why),
						) }),
						SettingsSection(h, { title: "Recent runs", card: "flush", children: w.spend.runs.map((run, i) =>
							h.view.key(run.id).style({ ...s.run, ...(i === 0 ? s.first : {}) }).children(
								h.view.style(s.runText).children(
									h.text.style(s.what).prop("numberOfLines", 1).children(run.what),
									h.text.style(s.note).children(`${run.by} · ${since(run.at, h.props.now)}${run.reason === undefined ? "" : ` · ${run.reason}`}`),
								),
								h.view.style(s.end).children(StatusBadge(h, runWords[run.status]), h.text.style(s.note).children(runTokens(run))),
							)) }),
					]
				}
			}
		})()
		return h.view.style(s.screen).prop("testID", `settings-${tab}`).children(SettingsBody(h, { title, titleInBar: true, lead, children: content }))
	},
})
