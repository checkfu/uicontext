import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import {
	type CatalogConnector,
	ConnectorCard,
	ConnectorCatalog,
	type ConnectorStatus,
} from "../../../src/kit/Connect.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// Connectors: a catalog to browse, and one connection in detail with where it applies. Connecting
// here flips the status at once; an app runs the real sign-in and sends the status back.

const Message = UiSchema.TaggedEnum({
	SetStatus: { id: Schema.String, status: Schema.String },
	SetApplies: { values: Schema.Array(Schema.String) },
})

const base: ReadonlyArray<CatalogConnector> = [
	{
		id: "chat",
		name: "Team chat",
		description: "Read channels you choose and post replies.",
		category: "Communication",
		status: "connected",
		account: "ana@example.com",
		usedBy: "Used by 4 workflows",
		can: ["connect", "disconnect"],
		disconnectWarning: "4 workflows pause until it's connected again.",
	},
	{
		id: "mail",
		name: "Mail",
		description: "Search, draft and send email as you.",
		category: "Communication",
		status: "expired",
		account: "ana@example.com",
		detail: "Sign-in expired Nov 27. Agents can't read mail until you reconnect.",
	},
	{
		id: "code",
		name: "Code host",
		description: "Repositories, issues and pull requests.",
		category: "Developer tools",
		status: "available",
	},
	{
		id: "docs",
		name: "Drive",
		description: "Search files and folders shared with you.",
		category: "Files",
		status: "syncing",
		account: "Shared by Ben",
		detail: "Indexing 1,240 of 3,100 files",
		can: ["connect", "disconnect"],
	},
	{
		id: "crm",
		name: "CRM",
		description: "Accounts, contacts and deals.",
		category: "Sales",
		status: "unavailable",
		lockedReason: "Turned off by your admin",
	},
	{
		id: "tracker",
		name: "Issue tracker",
		description: "Create and update issues from a conversation.",
		category: "Developer tools",
		status: "failed",
		detail: "The server stopped answering at 10:42. Nothing was changed.",
		secondary: { label: "View log", href: "#log" },
	},
]

export const ConnectSection = Html.component({
	name: "ConnectSection",
	model: Schema.Struct({
		statuses: Schema.Record(Schema.String, Schema.String),
		applies: Schema.Array(Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({ statuses: {}, applies: ["design", "support"] }),
	update: {
		SetStatus: ($, { id, status }) => $.evolve({ statuses: { ...$.model.statuses, [id]: status } }),
		SetApplies: ($, { values }) => $.evolve({ applies: values }),
	},
	view: (h, model) => {
		const statusOf = (c: CatalogConnector) => (model.statuses[c.id] as ConnectorStatus | undefined) ?? c.status
		const connectors = base.map((c) => ({ ...c, status: statusOf(c) }))
		const set = (id: string, status: ConnectorStatus) => Message.SetStatus({ id, status })
		return Section(h, {
			title: "Connector catalog and card",
			children: [
				ConnectorCatalog(h, {
					key: "catalog",
					props: { agentId: "gallery-connectors", label: "Connectors", connectors, searchable: true },
					onEmit: {
						RequestedConnect: ({ id }) => set(id, "connected"),
						RequestedReconnect: ({ id }) => set(id, "connected"),
						RequestedDisconnect: ({ id }) => set(id, "disconnected"),
						RequestedSecondary: () => undefined,
						RequestedApplies: () => undefined,
					},
				}),
				h.div.attrs(sx(gallery.column)).children(
					ConnectorCatalog(h, {
						key: "mine",
						props: {
							agentId: "gallery-my-connections",
							label: "Your connections",
							layout: "row",
							connectors: [
								{
									id: "mine-mail",
									name: "Mail",
									status: statusOf({ id: "mine-mail", name: "Mail", status: "expired" }),
									account: "ana@example.com",
									usedBy: "Used by 2 workflows",
									detail: "Expired Nov 27",
									can: ["connect", "disconnect"],
								},
								{
									id: "mine-calendar",
									name: "Calendar",
									status: statusOf({ id: "mine-calendar", name: "Calendar", status: "connected" }),
									account: "ana@example.com",
									owner: "Shared with the team",
									usedBy: "Used by 1 agent",
									can: ["connect", "disconnect"],
									disconnectWarning: "The scheduling agent stops booking meetings.",
								},
								{
									id: "mine-files",
									name: "Drive",
									status: "connected",
									account: "Shared by Ben",
									requiredReason: "Required by your team",
								},
							],
						},
						onEmit: {
							RequestedConnect: ({ id }) => set(id, "connected"),
							RequestedReconnect: ({ id }) => set(id, "connected"),
							RequestedDisconnect: ({ id }) => set(id, "disconnected"),
							RequestedSecondary: () => undefined,
							RequestedApplies: () => undefined,
						},
					}),
					ConnectorCard(h, {
						key: "detail",
						props: {
							id: "chat-detail",
							agentId: "gallery-connector-detail",
							name: "Team chat",
							description: "The agent replies in threads it's mentioned in, as itself.",
							status: (model.statuses["chat-detail"] as ConnectorStatus | undefined) ?? "limited",
							detail: "Can't read private channels: ask a workspace admin to allow them.",
							account: "Acme workspace",
							owner: "Connected by Ana",
							permissions: ["Read public channels", "Post in threads", "Add reactions"],
							can: ["connect", "disconnect"],
							disconnectWarning: "Replies in progress stop. Channel settings are kept for when it's connected again.",
							appliesTo: {
								legend: "Agents may use it in",
								options: [
									{ value: "design", label: "#design", checked: model.applies.includes("design") },
									{ value: "support", label: "#support", checked: model.applies.includes("support") },
									{ value: "eng", label: "#eng", checked: model.applies.includes("eng") },
									{ value: "exec", label: "#exec", checked: false, lockedReason: "Blocked by your admin" },
								],
							},
							secondary: { label: "Settings", href: "#settings" },
						},
						onEmit: {
							RequestedConnect: () => set("chat-detail", "connected"),
							RequestedReconnect: () => set("chat-detail", "connected"),
							RequestedDisconnect: () => set("chat-detail", "disconnected"),
							RequestedSecondary: () => undefined,
							RequestedApplies: ({ values }) => Message.SetApplies({ values }),
						},
					}),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
