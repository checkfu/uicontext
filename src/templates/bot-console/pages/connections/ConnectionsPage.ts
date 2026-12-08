import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { SidebarButton } from "../../../../AppShell.ts"
import { ConnectorCatalog, ConnectorStatus } from "../../../../Connect.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { Bot, connections } from "../../domain/Bot.ts"
import { formatList } from "../../../../domain/Format.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/connections`: the apps bots work in, searchable by name or kind. Each says which bots use it,
// and one whose sign-in expired says what stops until you reconnect. Disconnect one and those bots
// lose it. A real backend runs each sign-in; here the sample waits a moment and connects.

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
	body: { display: "flex", flexDirection: "column", gap: space.md, width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
	lead: { margin: 0, marginBottom: space.sm, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
})

const Props = Schema.Struct({ bots: Schema.Array(Bot), sidebarId: Schema.String })
const Model = Schema.Struct({ status: Schema.Record(Schema.String, ConnectorStatus) })

const namesOf = (bots: ReadonlyArray<Bot>, id: string) => bots.filter((b) => b.connections.includes(id)).map((b) => b.name)

/** where each app stands in the sample: the calendar isn't connected, and Social's sign-in expired */
const initial = (): Record<string, ConnectorStatus> =>
	Object.fromEntries(connections.map((c) => [c.id, c.id === "calendar" ? "available" : c.id === "social" ? "expired" : "connected"]))

export const ConnectionsPage = Html.component({
	name: "ConnectionsPage",
	props: Props,
	model: Model,
	message: ConnectionsPageMessage,
	reads: { locale: localeSource },
	// a sign-in in flight doesn't survive a reload
	restore: (model) => ({ status: Object.fromEntries(Object.entries(model.status).map(([id, s]) => [id, s === "connecting" ? initial()[id] ?? "available" : s])) }),
}).make({
	init: () => ({ status: initial() }),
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
						connectors: connections.map((c) => {
							const status = model.status[c.id] ?? "available"
							const names = namesOf(h.props.bots, c.id)
							const using = names.length === 0 ? undefined : formatList(names, "en-US")
							return {
								id: c.id, name: c.name, description: c.description, category: c.category, status,
								...(status === "connected" || status === "expired" ? { account: c.account } : {}),
								// a connection that isn't working names its bots in the line under it instead
								...(using === undefined || status !== "connected" ? {} : { usedBy: `Used by ${using}` }),
								...(status === "expired" ? { detail: `Its sign-in expired. ${using ?? "Bots"} can't use it until you reconnect.` }
									: using !== undefined && (status === "available" || status === "disconnected") ? { detail: `${using} can't use it until you connect it.` }
									: {}),
								can: ["connect", "disconnect"],
								disconnectWarning: using === undefined ? "No bot uses it yet." : `${using} stop using it.`,
							}
						}),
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
