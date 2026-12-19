import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	type CatalogConnector,
	ConnectorCard,
	ConnectorCardEvents,
	ConnectorCardMessage,
	type ConnectorCardProps,
	ConnectorCatalog,
	ConnectorCatalogEvents,
	ConnectorCatalogMessage,
	connectorStatusText,
	filterConnectors,
} from "../src/Connect.ts"
import { run, ssr, textOf } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

const chatConnector: ConnectorCardProps = {
	id: "chat",
	name: "Chat",
	description: "Read and post messages in channels you choose.",
	status: "connected",
	account: "ana@example.com",
	owner: "Your own account",
	usedBy: "Used by 4 workflows",
	permissions: ["Read messages", "Post messages"],
	can: ["connect", "disconnect"],
	disconnectWarning: "4 workflows pause until it's connected again.",
	appliesTo: {
		legend: "Agents may use it in",
		options: [
			{ value: "design", label: "#design", checked: true },
			{ value: "eng", label: "#eng", checked: false },
			{ value: "exec", label: "#exec", checked: false, lockedReason: "Set by your admin" },
		],
	},
}

const PageMessage = UiSchema.TaggedEnum({
	Disconnected: {},
	Connected: {},
	UpdatedApplies: { values: Schema.Array(Schema.String) },
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({}),
	model: Schema.Struct({ connected: Schema.Boolean, applies: Schema.Array(Schema.String) }),
	message: PageMessage,
}).make({
	init: () => ({ connected: true, applies: ["design"] }),
	update: {
		Disconnected: ($) => $.evolve({ connected: false }),
		Connected: ($) => $.evolve({ connected: true }),
		UpdatedApplies: ($, { values }) => $.evolve({ applies: values }),
	},
	view: (h, model) =>
		ConnectorCard(h, {
			props: {
				...chatConnector,
				status: model.connected ? "connected" : "disconnected",
				appliesTo: {
					legend: "Agents may use it in",
					options: (chatConnector.appliesTo?.options ?? []).map((o) => ({ ...o, checked: model.applies.includes(o.value) })),
				},
			},
			onEmit: {
				RequestedConnect: () => PageMessage.Connected(),
				RequestedReconnect: () => undefined,
				RequestedDisconnect: () => PageMessage.Disconnected(),
				RequestedSecondary: () => undefined,
				RequestedApplies: ({ values }) => PageMessage.UpdatedApplies({ values }),
			},
		}),
})

const catalog: ReadonlyArray<CatalogConnector> = [
	{ id: "chat", name: "Chat", description: "Messages and channels", category: "Communication", status: "connected" },
	{ id: "mail", name: "Mail", description: "Read and send email", category: "Communication", status: "expired" },
	{ id: "code", name: "Code host", description: "Repositories and pull requests", category: "Developer", status: "available" },
	{ id: "crm", name: "CRM", description: "Accounts and deals", category: "Sales", status: "unavailable", lockedReason: "Turned off by your admin" },
]

describe("K-CONNECT", () => {
	it("says where a connector stands, with one next step", async () => {
		expect(connectorStatusText({ status: "limited" })).toBe("Connected with limits")
		expect(connectorStatusText({ status: "available" })).toBe("Not connected")
		const html = await ssr(ConnectorCard, chatConnector)
		const text = textOf(html)
		expect(text).toContain("Connected")
		expect(text).toContain("ana@example.com · Your own account · Used by 4 workflows")
		expect(text).toContain("Read messages")
		expect(text).toContain("Disconnect")
		expect(html).toMatch(/<input [^>]*type="checkbox"[^>]*value="exec"[^>]*disabled/)
		const expired = textOf(await ssr(ConnectorCard, { ...chatConnector, status: "expired", detail: "Expired Nov 3" }))
		expect(expired).toContain("Reconnect")
		expect(expired).toContain("Expired Nov 3")
		const locked = textOf(await ssr(ConnectorCard, { ...chatConnector, status: "available", lockedReason: "Turned off by your admin" }))
		expect(locked).toContain("Turned off by your admin")
		expect(locked).not.toContain("Connect ")
		const required = textOf(await ssr(ConnectorCard, { ...chatConnector, requiredReason: "Required by your team" }))
		expect(required).toContain("Required by your team")
		expect(required).not.toContain("Disconnect")
	})

	it("story: disconnect asks first and says what stops", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(ConnectorCard, chatConnector)
					s.send(ConnectorCardMessage.ClickedDisconnect()).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.confirming).toBe(true)
					s.send(ConnectorCardMessage.ClickedKeep()).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.confirming).toBe(false)
					s.send(ConnectorCardMessage.ClickedDisconnect()).resolve(HtmlCommand.Focus, { found: true })
					s.send(ConnectorCardMessage.ConfirmedDisconnect()).emitted(ConnectorCardEvents.RequestedDisconnect())
					s.send(ConnectorCardMessage.ToggledApplies({ value: "eng", checked: true })).emitted(
						ConnectorCardEvents.RequestedApplies({ values: ["design", "eng"] }),
					)
					// a locked option doesn't change
					s.send(ConnectorCardMessage.ToggledApplies({ value: "exec", checked: true }))
					// connecting something already connected does nothing
					s.send(ConnectorCardMessage.ClickedConnect())
				}),
			),
		))

	it("agents connect only by asking, and disconnect or widen with confirmation", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(Page, {}, { allow: ["ConnectorCard.*"], confirm: true })
				const before = yield* snapshot("connector:chat")
				expect(before.state).toMatchObject({ status: "Connected", account: "ana@example.com", appliesTo: ["design"] })
				const names = before.actions.map((a: { name: string }) => a.name)
				expect(names).toEqual(["ConfirmedDisconnect", "ToggledApplies"])
				const locked = yield* act([
					{
						id: "connector:chat",
						action: "ToggledApplies",
						input: { value: "exec", checked: true },
						target: { appliesTo: ["design"] },
					},
				])
				expect(locked.results[0].error).toBe("exec can't be changed here.")
				const widened = yield* act([
					{
						id: "connector:chat",
						action: "ToggledApplies",
						input: { value: "eng", checked: true },
						target: { appliesTo: ["design"] },
					},
				])
				expect(widened.results[0].after.appliesTo).toEqual(["design", "eng"])
				const gone = yield* act([
					{ id: "connector:chat", action: "ConfirmedDisconnect", target: { name: "Chat", account: "ana@example.com" } },
				])
				expect(gone.results[0].after.status).toBe("Disconnected")
				const after = yield* snapshot("connector:chat")
				expect(after.actions.map((a: { name: string }) => a.name)).toContain("ClickedConnect")
			}),
		))

	it("the default policy lets an agent narrow where it applies, and refuses widening", () =>
		run(
			Effect.gen(function* () {
				const { act } = yield* withAgent(Page, {}, { allow: ["ConnectorCard.*"] })
				const widen = yield* act([
					{ id: "connector:chat", action: "ToggledApplies", input: { value: "eng", checked: true }, target: { appliesTo: ["design"] } },
				])
				expect(widen.results[0].error).toContain("needs a person to confirm")
				const narrow = yield* act([
					{ id: "connector:chat", action: "ToggledApplies", input: { value: "design", checked: false } },
				])
				expect(narrow.results[0].after.appliesTo).toEqual([])
			}),
		))

	it("filters the catalog by words and category", async () => {
		expect(filterConnectors(catalog, "pull", "").map((c) => c.id)).toEqual(["code"])
		expect(filterConnectors(catalog, "", "Communication").map((c) => c.id)).toEqual(["chat", "mail"])
		expect(filterConnectors(catalog, "send mail", "Communication").map((c) => c.id)).toEqual(["mail"])
		const html = await ssr(ConnectorCatalog, { label: "Connectors", connectors: catalog, searchable: true })
		expect(html).toContain('type="search"')
		expect(await ssr(ConnectorCatalog, { label: "Connectors", connectors: catalog })).not.toContain('type="search"')
		expect(textOf(html)).toContain("Turned off by your admin")
	})

	it("story: the catalog passes a card's request up with its id", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(ConnectorCatalog, { label: "Connectors", connectors: catalog })
					s.send(ConnectorCatalogMessage.UpdatedQuery({ query: "repo" }))
					expect(s.model.query).toBe("repo")
					s.send(ConnectorCatalogMessage.ConnectorAsked({ id: "code", event: "connect" })).emitted(
						ConnectorCatalogEvents.RequestedConnect({ id: "code" }),
					)
				}),
			),
		))

	it("agents search the catalog and see each card's status", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(
					ConnectorCatalog,
					{ agentId: "catalog", label: "Connectors", connectors: catalog },
					{ allow: ["ConnectorCatalog.*", "ConnectorCard.*"] },
				)
				const searched = yield* act([{ id: "catalog", action: "UpdatedQuery", input: { query: "mail" } }])
				expect(searched.results[0].after.shown).toEqual([{ id: "connector:mail", name: "Mail", status: "Expired" }])
				const card = yield* snapshot("connector:mail")
				expect(card.actions.map((a: { name: string }) => a.name)).toEqual(["ClickedReconnect"])
				const bad = yield* act([{ id: "catalog", action: "PickedCategory", input: { category: "Games" } }])
				expect(bad.results[0].error).toBe("There's no category Games.")
				yield* TestHost.settle
			}),
		))
})
