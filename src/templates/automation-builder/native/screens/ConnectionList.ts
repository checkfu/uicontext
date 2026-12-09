import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { ConnectorCatalog } from "../../../../native/Connect.ts"
import { Callout } from "../../../../native/Callout.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { accountCard, accountName, appCards, byOwner, connectedNotice, plural, sharedNotice, sharingNote, viewerOf } from "../../connectionCards.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { GetMembers } from "../../queries/Members.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { GetWorkspace } from "../../queries/Workspace.ts"
import { ConnectApp, DisconnectAccount, SetStanding, ShareConnection } from "../../writes.ts"
import { ListStandings } from "../../queries/Standings.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { standingItems, standingNotice } from "../../standingApprovals.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { styles as shared } from "../parts.ts"

// Connections on a phone: the browser's page (../../pages/connections/ConnectionsPage.ts) as two
// lists, the accounts workflows sign in with (yours, then what others shared) and the apps to
// connect. Your own reconnect, disconnect (asking first) and share with the workspace here, and the
// yeses workflows run under on your accounts are switches to take back or give again.

const ConnectionListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	Asked: { app: Schema.String, account: Schema.NullOr(Schema.String) },
	AskedDisconnect: { account: Schema.String },
	Connected: { app: Schema.String, label: Schema.String },
	Disconnected: { label: Schema.String },
	RefusedDisconnect: { reason: Schema.String },
	AskedShare: { account: Schema.String },
	SettledShare: { label: Schema.String, shared: Schema.Boolean, refusal: Schema.NullOr(Schema.String) },
	AskedStanding: { key: Schema.String, on: Schema.Boolean },
	SettledStanding: { key: Schema.String, on: Schema.Boolean, refusal: Schema.NullOr(Schema.String) },
})

const styles = themed((t) => ({
	body: { gap: t.space.lg, paddingHorizontal: t.space.lg },
} as const))

export const ConnectionList = Native.component({
	name: "ConnectionList",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ busy: Schema.NullOr(Schema.String), outcomes: Schema.Array(Outcome) }),
	message: ConnectionListMessage,
	reads: { theme: themeSource },
	queries: {
		connections: { query: ListConnections, args: () => ({}) },
		members: { query: GetMembers, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		standings: { query: ListStandings, args: () => ({}) },
		workflows: { query: ListWorkflows, args: () => ({}) },
	},
}).make({
	init: () => ({ busy: null, outcomes: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		Asked: ($, { app, account }) => ($.model.busy !== null ? $.model : $.evolve({ busy: account ?? app }).run(ConnectApp.make({ app, account }).pipe(
			Command.map((made) => ConnectionListMessage.Connected({ app, label: made.label })),
		))),
		AskedDisconnect: ($, { account }) => {
			const found = AsyncResult.getOrElse($.queries.connections, () => []).find((c) => c.id === account)
			return found === undefined ? $.model : $.run(DisconnectAccount.make({ account }).pipe(
				Command.match({
					onSuccess: () => ConnectionListMessage.Disconnected({ label: accountName(found) }),
					onFailure: ({ reason }) => ConnectionListMessage.RefusedDisconnect({ reason }),
				}),
			))
		},
		RefusedDisconnect: ($, { reason }) => $.send(ToastProvider, showToast({ id: `disconnect:${reason}`, title: reason, variant: "danger" })),
		Connected: ($, { app, label }) => $.evolve({ busy: null }).send(ToastProvider, showToast({ id: `connected:${app}:${label}`, title: connectedNotice(app, label), variant: "success" })),
		Disconnected: ($, { label }) => $.send(ToastProvider, showToast({ id: `disconnected:${label}`, title: `Disconnected ${label}.` })),
		AskedShare: ($, { account }) => {
			const found = AsyncResult.getOrElse($.queries.connections, () => []).find((c) => c.id === account)
			if (found === undefined) return $.model
			const label = accountName(found)
			return $.run(ShareConnection.make({ account, shared: !found.shared }).pipe(Command.match({
				onSuccess: (c) => ConnectionListMessage.SettledShare({ label, shared: c.shared, refusal: null }),
				onFailure: ({ reason }) => ConnectionListMessage.SettledShare({ label, shared: found.shared, refusal: reason }),
			})))
		},
		SettledShare: ($, { label, shared, refusal }) => $.send(ToastProvider, refusal !== null
			? showToast({ id: `share:${label}`, title: refusal, variant: "danger" })
			: showToast({ id: `share:${label}`, title: sharedNotice(label, shared), variant: "success" })),
		AskedStanding: ($, { key, on }) => ($.model.outcomes.some((o) => o.request === key && o._tag === "Pending") ? $.model
			: $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== key), pending(key)] }).run(SetStanding.make({ key, on }).pipe(Command.match({
				onSuccess: () => ConnectionListMessage.SettledStanding({ key, on, refusal: null }),
				onFailure: ({ reason }) => ConnectionListMessage.SettledStanding({ key, on, refusal: reason }),
			})))),
		SettledStanding: ($, { key, on, refusal }) => {
			const next = $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== key), ...(refusal === null ? [] : [refused(key, refusal)])] })
			return refusal !== null ? next : next.send(ToastProvider, showToast({ id: `standing:${key}`, title: standingNotice(on), variant: "success" }))
		},
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.connections
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading connections", fill: true, retry: ConnectionListMessage.PressedRetry(), ready: () => null }))
		const connections = result.value
		const viewer = viewerOf(AsyncResult.getOrElse(h.queries.members, () => null), AsyncResult.getOrElse(h.queries.workspace, () => null))
		const expired = connections.filter((c) => c.status === "expired" && c.owner === viewer.me)
		const note = sharingNote(connections, viewer)
		const standings = standingItems({
			standings: AsyncResult.getOrElse(h.queries.standings, () => []), connections, names: viewer.names, me: viewer.me, now: h.props.now, outcomes: model.outcomes,
			titles: new Map(AsyncResult.getOrElse(h.queries.workflows, () => []).map((w) => [w.id, w.title])),
		})
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "connections").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			h.text.style(s.section).prop("role", "heading").children("Connected accounts"),
			h.view.style(s.body).children(
				note !== undefined && h.text.style(s.meta).children(note),
				expired.length > 0 && Callout(h, { tone: "warning" }, `${plural(expired.length, "account needs", "accounts need")} signing in again. Steps that use ${expired.length === 1 ? "it" : "them"} fail until you reconnect.`),
				ConnectorCatalog(h, {
					key: "connected",
					props: { label: "Connected accounts", layout: "row", connectors: byOwner(connections, viewer.me).map((c) => accountCard(c, model.busy, viewer)), emptyTitle: "No accounts yet", emptyHint: "Connect an app below to use it in a step." },
					onEmit: only({
						RequestedConnect: ({ id }) => ConnectionListMessage.Asked({ app: connections.find((c) => c.id === id)?.app ?? id, account: id }),
						RequestedReconnect: ({ id }) => ConnectionListMessage.Asked({ app: connections.find((c) => c.id === id)?.app ?? id, account: id }),
						RequestedDisconnect: ({ id }) => ConnectionListMessage.AskedDisconnect({ account: id }),
						RequestedSecondary: ({ id }) => ConnectionListMessage.AskedShare({ account: id }),
					}),
				}),
			),
			standings.length > 0 && h.text.style(s.section).prop("role", "heading").children("Standing approvals"),
			standings.length > 0 && h.view.style(s.body).children(
				h.text.style(s.meta).children("A step that changes something through your account runs only with your yes for that exact version. Turn one off to take it back."),
				SettingList(h, {
					key: "standings",
					props: { label: "Standing approvals", items: standings },
					onEmit: only({ RequestedSwitch: ({ id, on }) => ConnectionListMessage.AskedStanding({ key: id, on }) }),
				}),
			),
			h.text.style(s.section).prop("role", "heading").children("Connect an app"),
			h.view.style(s.body).children(ConnectorCatalog(h, {
				key: "apps",
				props: { label: "Apps", layout: "row", searchable: true, searchPlaceholder: "Search apps", connectors: appCards(connections, model.busy) },
				onEmit: only({
					RequestedConnect: ({ id }) => ConnectionListMessage.Asked({ app: id, account: null }),
					RequestedReconnect: ({ id }) => ConnectionListMessage.Asked({ app: id, account: null }),
				}),
			})),
		)
	},
})
