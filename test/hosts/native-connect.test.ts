import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { ConnectorCardEvents, ConnectorCatalogEvents } from "../../src/Connect.core.ts"
import { ConnectorCard, ConnectorCatalog } from "../../src/native/Connect.ts"
import { role, run } from "./native.ts"

// Connections on a phone: the browser's core (../../src/Connect.core.ts), by touch.

const press = { x: 0, y: 0 }

describe("connections on native", () => {
	it("connects, reconnects, and disconnects only after asking", () =>
		run(
			Effect.gen(function* () {
				const off = yield* Play.make(ConnectorCard, { id: "crm", name: "Pipeline CRM", status: "available" })
				yield* off.fire(role("button", { name: "Connect" }), "press", press)
				expect(off.root.emitted).toEqual([ConnectorCardEvents.RequestedConnect()])

				const expired = yield* Play.make(ConnectorCard, { id: "crm", name: "Pipeline CRM", status: "expired" })
				yield* expired.fire(role("button", { name: "Reconnect" }), "press", press)
				expect(expired.root.emitted).toEqual([ConnectorCardEvents.RequestedReconnect()])

				const on = yield* Play.make(ConnectorCard, { id: "crm", name: "Pipeline CRM", status: "connected", account: "sales@example.com", can: ["connect", "disconnect"] })
				yield* on.fire(role("button", { name: "Disconnect" }), "press", press)
				expect(on.root.emitted).toEqual([])
				yield* on.fire(role("button", { name: "Keep it" }), "press", press)
				yield* on.expect(role("button", { name: "Keep it" })).toBeAbsent()
				yield* on.fire(role("button", { name: "Disconnect" }), "press", press)
				yield* on.fire(Locator.testId("confirm-disconnect-crm"), "press", press)
				expect(on.root.emitted).toEqual([ConnectorCardEvents.RequestedDisconnect()])
			}),
		))

	it("offers no step on a locked connector", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ConnectorCard, { id: "crm", name: "Pipeline CRM", status: "unavailable", lockedReason: "Ask an admin" })
				yield* play.expect(Locator.text("Ask an admin")).toExist()
				yield* play.expect(role("button", { name: "Connect" })).toBeAbsent()
			}),
		))

	it("searches the catalog and passes a card's step on with its id", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ConnectorCatalog, {
					label: "Apps", searchable: true,
					connectors: [
						{ id: "crm", name: "Pipeline CRM", category: "Sales", status: "available" },
						{ id: "sheets", name: "Sheets", category: "Productivity", status: "available" },
					],
				})
				yield* play.fire(role("button", { name: "Sales" }), "press", press)
				yield* play.expect(Locator.text("Sheets", { exact: false })).toBeAbsent()
				yield* play.fire(role("button", { name: "Connect" }), "press", press)
				expect(play.root.emitted).toEqual([ConnectorCatalogEvents.RequestedConnect({ id: "crm" })])
			}),
		))
})
