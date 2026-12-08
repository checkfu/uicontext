import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { ConnectorCatalog } from "../../../../native/Connect.ts"
import { Callout } from "../../../../native/Callout.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { accountCard, accountName, appCards, connectedNotice, plural } from "../../connectionCards.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { ConnectApp, DisconnectAccount } from "../../writes.ts"
import { styles as shared } from "../parts.ts"

// Connections on a phone: the browser's page (../../pages/connections/ConnectionsPage.ts) as two
// lists, the accounts workflows sign in with and the apps to connect. An expired account reconnects
// here; Disconnect asks first and says what stops.

const ConnectionListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	Asked: { app: Schema.String, account: Schema.NullOr(Schema.String) },
	AskedDisconnect: { account: Schema.String },
	Connected: { app: Schema.String, label: Schema.String },
	Disconnected: { label: Schema.String },
	Failed: {},
})

const styles = themed((t) => ({
	body: { gap: t.space.lg, paddingHorizontal: t.space.lg },
} as const))

export const ConnectionList = Native.component({
	name: "ConnectionList",
	props: Schema.Struct({}),
	model: Schema.Struct({ busy: Schema.NullOr(Schema.String) }),
	message: ConnectionListMessage,
	reads: { theme: themeSource },
	queries: { connections: { query: ListConnections, args: () => ({}) } },
}).make({
	init: () => ({ busy: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		Asked: ($, { app, account }) => ($.model.busy !== null ? $.model : $.evolve({ busy: account ?? app }).run(ConnectApp.make({ app, account }).pipe(Command.match({
			onSuccess: (made) => ConnectionListMessage.Connected({ app, label: made.label }),
			onFailure: () => ConnectionListMessage.Failed(),
		})))),
		AskedDisconnect: ($, { account }) => {
			const found = AsyncResult.getOrElse($.queries.connections, () => []).find((c) => c.id === account)
			return found === undefined ? $.model : $.run(DisconnectAccount.make({ account }).pipe(Command.match({
				onSuccess: () => ConnectionListMessage.Disconnected({ label: accountName(found) }),
				onFailure: () => ConnectionListMessage.Failed(),
			})))
		},
		Connected: ($, { app, label }) => $.evolve({ busy: null }).send(ToastProvider, showToast({ id: `connected:${app}:${label}`, title: connectedNotice(app, label), variant: "success" })),
		Disconnected: ($, { label }) => $.send(ToastProvider, showToast({ id: `disconnected:${label}`, title: `Disconnected ${label}.` })),
		Failed: ($) => $.evolve({ busy: null }).send(ToastProvider, showToast({ id: "connect-failed", title: "Couldn't change the connection", variant: "danger" })),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.connections
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: "Loading connections", fill: true, retry: ConnectionListMessage.PressedRetry(), ready: () => null }))
		const connections = result.value
		const expired = connections.filter((c) => c.status === "expired")
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "connections").children(
			h.text.style(s.section).prop("role", "heading").children("Connected accounts"),
			h.view.style(s.body).children(
				expired.length > 0 && Callout(h, { tone: "warning" }, `${plural(expired.length, "account needs", "accounts need")} signing in again. Steps that use ${expired.length === 1 ? "it" : "them"} fail until you reconnect.`),
				ConnectorCatalog(h, {
					key: "connected",
					props: { label: "Connected accounts", layout: "row", connectors: connections.map((c) => accountCard(c, model.busy)), emptyTitle: "No accounts yet", emptyHint: "Connect an app below to use it in a step." },
					onEmit: {
						RequestedConnect: ({ id }) => ConnectionListMessage.Asked({ app: connections.find((c) => c.id === id)?.app ?? id, account: id }),
						RequestedReconnect: ({ id }) => ConnectionListMessage.Asked({ app: connections.find((c) => c.id === id)?.app ?? id, account: id }),
						RequestedDisconnect: ({ id }) => ConnectionListMessage.AskedDisconnect({ account: id }),
					},
				}),
			),
			h.text.style(s.section).prop("role", "heading").children("Connect an app"),
			h.view.style(s.body).children(ConnectorCatalog(h, {
				key: "apps",
				props: { label: "Apps", layout: "row", searchable: true, searchPlaceholder: "Search apps", connectors: appCards(connections, model.busy) },
				onEmit: {
					RequestedConnect: ({ id }) => ConnectionListMessage.Asked({ app: id, account: null }),
					RequestedReconnect: ({ id }) => ConnectionListMessage.Asked({ app: id, account: null }),
				},
			})),
		)
	},
})
