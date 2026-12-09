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
import { accountCard, accountName, appCards, byOwner, connectedNotice, plural, sharedNotice, sharingNote, viewerOf } from "../../connectionCards.ts"
import { ConnectApp, DisconnectAccount, SetStanding, ShareConnection } from "../../writes.ts"
import { ListStandings } from "../../queries/Standings.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { standingItems, standingNotice } from "../../standingApprovals.ts"
import { SettingList } from "../../../../SettingList.ts"
import { Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { GetMembers } from "../../queries/Members.ts"
import { GetWorkspace } from "../../queries/Workspace.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, SIDEBAR } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"
import { Callout } from "../../../../Callout.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/connections`: the accounts workflows sign in with, yours and the ones others shared, each with
// where it stands and how many workflows use it, and every app that signs in. Your own reconnect,
// disconnect (asking first, saying what stops) and share with the workspace here, and take back (or
// give again) the yes each workflow runs under to change things through your accounts.

export const ConnectionsPageMessage = UiSchema.TaggedEnum({
	RequestedConnect: { app: Schema.String, account: Schema.NullOr(Schema.String) },
	RequestedDisconnect: { account: Schema.String },
	SucceededConnect: { app: Schema.String, label: Schema.String },
	SucceededDisconnect: { label: Schema.String },
	RefusedDisconnect: { reason: Schema.String },
	RequestedShare: { account: Schema.String },
	SettledShare: { label: Schema.String, shared: Schema.Boolean, refusal: Schema.NullOr(Schema.String) },
	RequestedStanding: { key: Schema.String, on: Schema.Boolean },
	SettledStanding: { key: Schema.String, on: Schema.Boolean, refusal: Schema.NullOr(Schema.String) },
	ClickedRetry: {},
})
type ConnectionsPageMessage = typeof ConnectionsPageMessage.Type

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1040, marginInline: "auto", display: "grid", gap: space.xxl, padding: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	intro: { display: "grid", gap: space.xs },
	section: { display: "grid", gap: space.md },
	heading: { display: "grid", gap: space.xxs },
	h2: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
})

const ConnectionsPageModel = Schema.Struct({ busy: Schema.NullOr(Schema.String), notice: Schema.NullOr(Schema.String), refusal: Schema.NullOr(Schema.String), outcomes: Schema.Array(Outcome) })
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
		RequestedShare: { description: "Share one of your connections with the workspace by id, or stop sharing it" },
		RequestedStanding: { description: "Take back (on: false) or give again (on: true) your standing yes by its key" },
	},
})

export const ConnectionsPageNoDeps = Html.component({
	name: "ConnectionsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: ConnectionsPageModel,
	message: ConnectionsPageMessage,
	reads: { locale: localeSource },
	queries: {
		connections: { query: ListConnections, args: () => ({}) },
		members: { query: GetMembers, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		standings: { query: ListStandings, args: () => ({}) },
		workflows: { query: ListWorkflows, args: () => ({}) },
	},
	restore: () => ({ busy: null, notice: null, refusal: null, outcomes: [] }),
}).make({
	init: () => ({ busy: null, notice: null, refusal: null, outcomes: [] }),
	subscriptions: ($) => [ConnectionsPageAgent($)],
	update: ($, message: ConnectionsPageMessage) => {
		const connections = AsyncResult.getOrElse($.queries.connections, () => [] as ReadonlyArray<Connection>)
		switch (message._tag) {
			case "RequestedConnect":
				return $.model.busy !== null ? $.model
					: $.evolve({ busy: message.account ?? message.app, notice: null, refusal: null }).run(ConnectApp.make({ app: message.app, account: message.account }).pipe(
						Command.map((made) => ConnectionsPageMessage.SucceededConnect({ app: message.app, label: made.label })),
						Command.afterRefetch("3 seconds"),
					))
			case "RequestedDisconnect": {
				const found = connections.find((c) => c.id === message.account)
				return found === undefined ? $.model : $.run(DisconnectAccount.make({ account: found.id }).pipe(
					Command.match({
						onSuccess: () => ConnectionsPageMessage.SucceededDisconnect({ label: accountName(found) }),
						onFailure: ({ reason }) => ConnectionsPageMessage.RefusedDisconnect({ reason }),
					}),
					Command.afterRefetch("3 seconds"),
				))
			}
			case "SucceededConnect":
				return $.evolve({ busy: null, notice: connectedNotice(message.app, message.label) })
			case "SucceededDisconnect":
				return $.evolve({ notice: `Disconnected ${message.label}.` })
			case "RefusedDisconnect":
				return $.evolve({ notice: null, refusal: message.reason })
			case "RequestedShare": {
				const found = connections.find((c) => c.id === message.account)
				if (found === undefined) return $.model
				const label = accountName(found)
				return $.evolve({ notice: null, refusal: null }).run(ShareConnection.make({ account: found.id, shared: !found.shared }).pipe(Command.match({
					onSuccess: (c) => ConnectionsPageMessage.SettledShare({ label, shared: c.shared, refusal: null }),
					onFailure: ({ reason }) => ConnectionsPageMessage.SettledShare({ label, shared: found.shared, refusal: reason }),
				})))
			}
			case "SettledShare":
				return message.refusal !== null ? $.evolve({ refusal: message.refusal }) : $.evolve({ notice: sharedNotice(message.label, message.shared) })
			case "RequestedStanding":
				return $.model.outcomes.some((o) => o.request === message.key && o._tag === "Pending") ? $.model
					: $.evolve({ notice: null, outcomes: [...$.model.outcomes.filter((o) => o.request !== message.key), pending(message.key)] }).run(SetStanding.make({ key: message.key, on: message.on }).pipe(Command.match({
						onSuccess: () => ConnectionsPageMessage.SettledStanding({ key: message.key, on: message.on, refusal: null }),
						onFailure: ({ reason }) => ConnectionsPageMessage.SettledStanding({ key: message.key, on: message.on, refusal: reason }),
					})))
			case "SettledStanding":
				return $.evolve({
					outcomes: [...$.model.outcomes.filter((o) => o.request !== message.key), ...(message.refusal === null ? [] : [refused(message.key, message.refusal)])],
					...(message.refusal === null ? { notice: standingNotice(message.on) } : {}),
				})
			case "ClickedRetry": return $.run(ReloadWorkflows.make())
		}
	},
	view: (h, model) => {
		const result = h.queries.connections
		const connections = AsyncResult.getOrElse(result, () => [] as ReadonlyArray<Connection>)
		const viewer = viewerOf(AsyncResult.getOrElse(h.queries.members, () => null), AsyncResult.getOrElse(h.queries.workspace, () => null))
		const note = sharingNote(connections, viewer)
		const available = appCards(connections, model.busy)
		const expired = connections.filter((c) => c.status === "expired" && c.owner === viewer.me)
		const standings = standingItems({
			standings: AsyncResult.getOrElse(h.queries.standings, () => []), connections, names: viewer.names, me: viewer.me, now: h.props.now, outcomes: model.outcomes, locale: h.reads.locale?.locale,
			titles: new Map(AsyncResult.getOrElse(h.queries.workflows, () => []).map((w) => [w.id, w.title])),
		})
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Connections" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.intro)).children(
					h.h1.attrs(sx(frame.title)).children("Connections"),
					h.p.attrs(sx(frame.hint)).children("The accounts your workflows sign in with. Yours stay yours until you share them with the workspace. Sign-ins are encrypted."),
				),
				h.div.key("notice").attrs({ ...sx(liveRegion.quiet), role: "status" }).children(model.notice !== null ? Callout(h, { tone: "success" }, model.notice) : null),
				model.refusal !== null && h.div.key("refusal").attrs({ role: "alert" }).children(Callout(h, { tone: "danger" }, model.refusal)),
				expired.length > 0 && h.div.key("expired").children(Callout(h, { tone: "warning" },
					`${plural(expired.length, "account needs", "accounts need")} signing in again. Steps that use ${expired.length === 1 ? "it" : "them"} fail until you reconnect.`)),
				h.section.attrs({ "aria-labelledby": "connected-title", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.heading)).children(
						h.h2.attrs({ id: "connected-title", ...sx(styles.h2) }).children("Connected accounts"),
						note !== undefined && h.p.attrs(sx(frame.hint)).children(note),
					),
					QueryView(h, result, {
						label: "Loading connections",
						fill: true,
						loading: () => SkeletonList(h, { label: "Loading connections", shape: "rows", count: 4 }),
						copy: { Unreachable: "Couldn’t load your connections." },
						retry: ConnectionsPageMessage.ClickedRetry(),
						ready: () => ConnectorCatalog(h, { key: "connected", props: {
							label: "Connected accounts", agentId: "connections:connected", layout: "row", searchable: connections.length > 6,
							connectors: byOwner(connections, viewer.me).map((c) => accountCard(c, model.busy, viewer)),
							emptyTitle: "No accounts yet", emptyHint: "Connect an app below to use it in a step.",
						}, onEmit: only({
							RequestedConnect: ({ id }) => ConnectionsPageMessage.RequestedConnect({ app: connections.find((c) => c.id === id)?.app ?? id, account: id }),
							RequestedReconnect: ({ id }) => ConnectionsPageMessage.RequestedConnect({ app: connections.find((c) => c.id === id)?.app ?? id, account: id }),
							RequestedDisconnect: ({ id }) => ConnectionsPageMessage.RequestedDisconnect({ account: id }),
							RequestedSecondary: ({ id }) => ConnectionsPageMessage.RequestedShare({ account: id }),
						}) }),
					}),
				),
				standings.length > 0 && h.section.key("standings").attrs({ "aria-labelledby": "standings-title", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.heading)).children(
						h.h2.attrs({ id: "standings-title", ...sx(styles.h2) }).children("Standing approvals"),
						h.p.attrs(sx(frame.hint)).children("A step that changes something through your account runs only with your yes for that exact version. Publishing or testing gives it; any change to the steps needs it again. Turn one off to take it back."),
					),
					SettingList(h, {
						key: "standings",
						props: { label: "Standing approvals", agentId: "standing-approvals", items: standings },
						onEmit: only({ RequestedSwitch: ({ id, on }) => ConnectionsPageMessage.RequestedStanding({ key: id, on }) }),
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
	Layer.mergeAll(ListConnections.layer, GetMembers.layer, GetWorkspace.layer, ListStandings.layer, ListWorkflows.layer, ConnectApp.layer, DisconnectAccount.layer, ShareConnection.layer, SetStanding.layer).pipe(Layer.provide(WorkflowsLive)),
))
