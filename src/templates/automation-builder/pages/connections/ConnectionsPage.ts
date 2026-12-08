import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { ConnectorCatalog } from "../../../../Connect.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"

import { sx, liveRegion } from "../../../../Sx.ts"
import { font, space, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import type { Connection } from "../../domain/Apps.ts"
import { accountCard, accountName, appCards, connectedNotice, plural } from "../../connectionCards.ts"
import { ConnectApp, DisconnectAccount } from "../../writes.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, SIDEBAR } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"
import { Callout } from "../../../../Callout.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/connections`: the accounts workflows sign in with, each with where it stands and how many
// workflows use it, and every app that signs in, to connect another account. An expired account is
// reconnected here; disconnecting asks first and says what stops.

export const ConnectionsPageMessage = UiSchema.TaggedEnum({
	RequestedConnect: { app: Schema.String, account: Schema.NullOr(Schema.String) },
	RequestedDisconnect: { account: Schema.String },
	SucceededConnect: { app: Schema.String, label: Schema.String },
	SucceededDisconnect: { label: Schema.String },
	ClickedRetry: {},
})
type ConnectionsPageMessage = typeof ConnectionsPageMessage.Type

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1040, marginInline: "auto", display: "grid", gap: space.xxl, padding: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	intro: { display: "grid", gap: space.xs },
	section: { display: "grid", gap: space.md },
	h2: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
})

const ConnectionsPageModel = Schema.Struct({ busy: Schema.NullOr(Schema.String), notice: Schema.NullOr(Schema.String) })
type ConnectionsPageModel = typeof ConnectionsPageModel.Type

const ConnectionsPageAgent = Agent.contract({
	component: "ConnectionsPage",
	message: ConnectionsPageMessage,
	id: () => "connections",
	label: () => "Connections",
	snapshot: {
		schema: Schema.Struct({ busy: Schema.NullOr(Schema.String) }),
		from: (model: ConnectionsPageModel) => ({ busy: model.busy }),
	},
	actions: {
		RequestedConnect: { description: "Connect an app by id, or sign in again to an account by id" },
	},
})

export const ConnectionsPageNoDeps = Html.component({
	name: "ConnectionsPage",
	props: Schema.Struct({}),
	model: ConnectionsPageModel,
	message: ConnectionsPageMessage,
	reads: { locale: localeSource },
	queries: { connections: { query: ListConnections, args: () => ({}) } },
	restore: () => ({ busy: null, notice: null }),
}).make({
	init: () => ({ busy: null, notice: null }),
	subscriptions: ($) => [ConnectionsPageAgent($)],
	update: ($, message: ConnectionsPageMessage) => {
		const connections = AsyncResult.getOrElse($.queries.connections, () => [] as ReadonlyArray<Connection>)
		switch (message._tag) {
			case "RequestedConnect":
				return $.model.busy !== null ? $.model
					: $.evolve({ busy: message.account ?? message.app, notice: null }).run(ConnectApp.make({ app: message.app, account: message.account }).pipe(
						Command.map((made) => ConnectionsPageMessage.SucceededConnect({ app: message.app, label: made.label })),
						Command.afterRefetch("3 seconds"),
					))
			case "RequestedDisconnect": {
				const found = connections.find((c) => c.id === message.account)
				return found === undefined ? $.model : $.run(DisconnectAccount.make({ account: found.id }).pipe(
					Command.map(() => ConnectionsPageMessage.SucceededDisconnect({ label: accountName(found) })),
					Command.afterRefetch("3 seconds"),
				)))
			}
			case "SucceededConnect":
				return $.evolve({ busy: null, notice: connectedNotice(message.app, message.label) })
			case "SucceededDisconnect":
				return $.evolve({ notice: `Disconnected ${message.label}.` })
			case "ClickedRetry": return $.run(ReloadWorkflows.make())
		}
	},
	view: (h, model) => {
		const result = h.queries.connections
		const connections = AsyncResult.getOrElse(result, () => [] as ReadonlyArray<Connection>)
		const available = appCards(connections, model.busy)
		const expired = connections.filter((c) => c.status === "expired")
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Connections" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.intro)).children(
					h.h1.attrs(sx(frame.title)).children("Connections"),
					h.p.attrs(sx(frame.hint)).children("The accounts your workflows sign in with. Sign-ins are encrypted, and you can remove one at any time."),
				),
				h.div.key("notice").attrs({ ...sx(liveRegion.quiet), role: "status" }).children(model.notice !== null ? Callout(h, { tone: "success" }, model.notice) : null),
				expired.length > 0 && h.div.key("expired").children(Callout(h, { tone: "warning" },
					`${plural(expired.length, "account needs", "accounts need")} signing in again. Steps that use ${expired.length === 1 ? "it" : "them"} fail until you reconnect.`)),
				h.section.attrs({ "aria-labelledby": "connected-title", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "connected-title", ...sx(styles.h2) }).children("Connected accounts"),
					QueryView(h, result, {
						label: "Loading connections",
						fill: true,
						loading: () => SkeletonList(h, { label: "Loading connections", shape: "rows", count: 4 }),
						copy: { Unreachable: "Couldn’t load your connections." },
						retry: ConnectionsPageMessage.ClickedRetry(),
						ready: () => ConnectorCatalog(h, { key: "connected", props: {
							label: "Connected accounts", agentId: "connections:connected", layout: "row", searchable: connections.length > 6,
							connectors: connections.map((c) => accountCard(c, model.busy)),
							emptyTitle: "No accounts yet", emptyHint: "Connect an app below to use it in a step.",
						}, onEmit: only({
							RequestedConnect: ({ id }) => ConnectionsPageMessage.RequestedConnect({ app: connections.find((c) => c.id === id)?.app ?? id, account: id }),
							RequestedReconnect: ({ id }) => ConnectionsPageMessage.RequestedConnect({ app: connections.find((c) => c.id === id)?.app ?? id, account: id }),
							RequestedDisconnect: ({ id }) => ConnectionsPageMessage.RequestedDisconnect({ account: id }),
						}) }),
					}),
				),
				h.section.attrs({ "aria-labelledby": "apps-title", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "apps-title", ...sx(styles.h2) }).children("Connect an app"),
					ConnectorCatalog(h, { key: "apps", props: {
						label: "Apps", agentId: "connections:apps", layout: "card", searchable: true, searchPlaceholder: "Search apps", connectors: available,
					}, onEmit: only({
						RequestedConnect: ({ id }) => ConnectionsPageMessage.RequestedConnect({ app: id, account: null }),
						RequestedReconnect: ({ id }) => ConnectionsPageMessage.RequestedConnect({ app: id, account: null }),
					}) }),
				),
			)),
		)
	},
})

export const ConnectionsPage = ConnectionsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListConnections.layer, ConnectApp.layer, DisconnectAccount.layer).pipe(Layer.provide(WorkflowsLive)),
))
