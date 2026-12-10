import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { SidebarButton } from "../../../../AppShell.ts"
import { ConnectorCatalog, ConnectorStatus } from "../../../../Connect.ts"
import { sx } from "../../../../Sx.ts"
import { color, density, font, leading, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { Bot } from "../../domain/Bot.ts"
import { connectorsOf, initialConnectorStatus, settledStatus, signIn } from "../../connectors.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/connections`: the apps bots work in, searchable by name or kind. Each says which bots use it,
// and one whose sign-in expired says what stops until you reconnect. Disconnect one and those bots
// lose it. The cards come from ../../connectors.ts, shared with the phone's screen.

export const ConnectionsPageMessage = UiSchema.TaggedEnum({
	RequestedConnect: { connection: Schema.String },
	RequestedDisconnect: { connection: Schema.String },
	CompletedConnect: { connection: Schema.String },
})

/** Stands in for a connection's sign-in: waits, then answers. */
const Connect = Command.make("bot-console/Connect", { args: { connection: Schema.String } }, ({ connection }) =>
	Effect.as(signIn, ConnectionsPageMessage.CompletedConnect({ connection })))

const phone = "@container connections (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "connections", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.md, width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
	lead: { margin: 0, marginBottom: space.sm, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
})

const Props = Schema.Struct({ bots: Schema.Array(Bot), sidebarId: Schema.String })
const Model = Schema.Struct({ status: Schema.Record(Schema.String, ConnectorStatus) })

export const ConnectionsPage = Html.component({
	name: "ConnectionsPage",
	props: Props,
	model: Model,
	message: ConnectionsPageMessage,
	reads: { locale: localeSource },
	// a sign-in in flight doesn't survive a reload
	restore: (model) => ({ status: settledStatus(model.status) }),
}).make({
	init: () => ({ status: initialConnectorStatus() }),
	update: {
		RequestedConnect: ($, { connection }) => $.evolve({ status: (all) => ({ ...all, [connection]: "connecting" }) }).run(Connect.make({ connection })),
		CompletedConnect: ($, { connection }) => $.evolve({ status: (all) => ({ ...all, [connection]: "connected" }) }),
		RequestedDisconnect: ($, { connection }) => $.evolve({ status: (all) => ({ ...all, [connection]: "disconnected" }) }),
	},
	view: (h, model) =>
		h.section.attrs({ "aria-labelledby": "connections-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "connections-title", ...sx(styles.title) }).children("Connections"),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.p.attrs(sx(styles.lead)).children("Apps your bots work in. Anything that sends, posts or orders still waits for your OK."),
				ConnectorCatalog(h, {
					key: "apps",
					props: {
						label: "Apps", agentId: "bot-console-connections", layout: "row", searchable: true, searchPlaceholder: "Find an app",
						connectors: connectorsOf(h.props.bots, model.status),
					},
					onEmit: only({
						RequestedConnect: ({ id }) => ConnectionsPageMessage.RequestedConnect({ connection: id }),
						RequestedReconnect: ({ id }) => ConnectionsPageMessage.RequestedConnect({ connection: id }),
						RequestedDisconnect: ({ id }) => ConnectionsPageMessage.RequestedDisconnect({ connection: id }),
					}),
				}),
			)),
		),
})
