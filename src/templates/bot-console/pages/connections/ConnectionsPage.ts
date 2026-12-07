import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { SidebarButton } from "../../../../AppShell.ts"
import { ConnectorCard } from "../../../../Connect.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { Bot, connections } from "../../domain/Bot.ts"
import { formatList } from "../../../../domain/Format.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/connections`: the apps bots work in. Each says which bots use it; disconnect one and those bots
// lose it. A real backend runs each connection's sign-in; here the sample waits a moment and connects.

export const ConnectionsPageMessage = UiSchema.TaggedEnum({
	RequestedConnect: { connection: Schema.String },
	RequestedDisconnect: { connection: Schema.String },
	CompletedConnect: { connection: Schema.String },
})

/** Stands in for a connection's sign-in: waits, then answers. */
const Connect = Command.make("bot-console/Connect", { args: { connection: Schema.String } }, ({ connection }) =>
	Effect.as(Effect.sleep("700 millis"), ConnectionsPageMessage.CompletedConnect({ connection })))

const phone = "@container connections (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "connections", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: 56, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.base, fontWeight: weight.semibold },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.md, width: "100%", maxWidth: 640, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
	lead: { margin: 0, marginBottom: space.sm, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
})

const Props = Schema.Struct({ bots: Schema.Array(Bot), sidebarId: Schema.String })
const Model = Schema.Struct({ connected: Schema.Array(Schema.String), connecting: Schema.Array(Schema.String) })

const usedBy = (bots: ReadonlyArray<Bot>, id: string) => {
	const names = bots.filter((b) => b.connections.includes(id)).map((b) => b.name)
	return names.length === 0 ? "No bot uses it yet." : `${formatList(names, "en-US")} stop using it.`
}

export const ConnectionsPage = Html.component({
	name: "ConnectionsPage",
	props: Props,
	model: Model,
	message: ConnectionsPageMessage,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, connecting: [] }),
}).make({
	init: () => ({ connected: connections.map((c) => c.id).filter((id) => id !== "calendar"), connecting: [] }),
	update: {
		RequestedConnect: ($, { connection }) => $.evolve({ connecting: (all) => [...all, connection] }).run(Connect.make({ connection })),
		CompletedConnect: ($, { connection }) => $.evolve({ connecting: (all) => all.filter((c) => c !== connection), connected: (all) => [...all, connection] }),
		RequestedDisconnect: ($, { connection }) => $.evolve({ connected: (all) => all.filter((c) => c !== connection) }),
	},
	view: (h, model) =>
		h.section.attrs({ "aria-labelledby": "connections-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "connections-title", ...sx(styles.title) }).children("Connections"),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.p.attrs(sx(styles.lead)).children("Apps your bots work in. Anything that sends, posts or orders still waits for your OK."),
				connections.map((c) => ConnectorCard(h, {
					key: c.id,
					props: {
						id: c.id, name: c.name, description: c.description,
						status: model.connecting.includes(c.id) ? "connecting" : model.connected.includes(c.id) ? "connected" : "available",
						...(model.connected.includes(c.id) ? { account: c.account } : {}),
						can: ["connect", "disconnect"], disconnectWarning: usedBy(h.props.bots, c.id),
					},
					onEmit: only({
						RequestedConnect: () => ConnectionsPageMessage.RequestedConnect({ connection: c.id }),
						RequestedReconnect: () => ConnectionsPageMessage.RequestedConnect({ connection: c.id }),
						RequestedDisconnect: () => ConnectionsPageMessage.RequestedDisconnect({ connection: c.id }),
					}),
				})),
			)),
		),
})
