import { Locator, Play } from "effect/ui/testing"
import { Effect, Redacted } from "effect"
import { describe, expect, it } from "vitest"
import { ClientGrantsEvents, type ClientGrantsProps } from "../../src/ClientGrants.core.ts"
import { clientSetup, grantRequestOf, parseReach } from "../../src/domain/ClientGrant.ts"
import { ClientGrants } from "../../src/native/ClientGrants.ts"
import { role, run } from "./native.ts"

// Grants for outside AI clients on a phone: the browser's core (../../src/ClientGrants.core.ts), by touch.

const press = { x: 0, y: 0 }
const DAY = 86_400_000

const props: ClientGrantsProps = {
	now: "2026-11-30T13:45:00.000Z",
	appName: "Workflows",
	url: "https://example.com/mcp",
	locale: "en-US",
	grants: [
		{ id: "g1", client: "Editor on my laptop", level: 2, reach: [], issuedAt: "2026-11-28T10:00:00.000Z", expiresAt: "2026-12-05T10:00:00.000Z", lastUsedAt: "2026-11-30T12:45:00.000Z" },
		{ id: "g0", client: "Old script", level: 1, reach: ["Lead intake"], issuedAt: "2026-10-01T10:00:00.000Z", expiresAt: "2026-11-01T10:00:00.000Z" },
	],
}

describe("client grants rules", () => {
	it("reads a form into a grant, or names the wrong field", () => {
		expect(parseReach("Lead intake, Billing\nLead intake,  ")).toEqual(["Lead intake", "Billing"])
		expect(grantRequestOf({ client: "  ", level: 1, reach: "", lifetime: 7 * DAY })).toEqual({ _tag: "Problem", field: "client" })
		expect(grantRequestOf({ client: "Bot", level: 1, reach: "", lifetime: 5 })).toEqual({ _tag: "Problem", field: "lifetime" })
		expect(grantRequestOf({ client: " Bot ", level: 3, reach: "a, b", lifetime: DAY })).toEqual({ _tag: "Ok", request: { client: "Bot", level: 3, reach: ["a", "b"], lifetime: DAY } })
		const [config] = clientSetup({ appName: "My Workflows", url: "https://example.com/mcp", token: "tok" })
		expect(JSON.parse(config!.text)).toEqual({ mcpServers: { "my-workflows": { url: "https://example.com/mcp", headers: { Authorization: "Bearer tok" } } } })
	})
})

describe("client grants on native", () => {
	it("asks for a named client, then for the grant as picked", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ClientGrants, props)
				yield* play.fire(Locator.testId("client-grant-make"), "press", press)
				yield* play.expect(Locator.text("Name the client in under 100 characters, so you can tell it apart.")).toExist()
				expect(play.root.emitted).toEqual([])
				yield* play.fire(Locator.testId("client-grant-name"), "input", { value: "Night bot" })
				yield* play.fire(role("radio", { name: "Everything" }), "press", press)
				yield* play.fire(role("button", { name: "30 days" }), "press", press)
				yield* play.fire(Locator.testId("client-grant-make"), "press", press)
				expect(play.root.emitted).toEqual([ClientGrantsEvents.RequestedGrant({ request: { client: "Night bot", level: 3, reach: [], lifetime: 30 * DAY } })])
			}),
		))

	it("shows the new token once, then starts the form over", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ClientGrants, { ...props, made: { client: "Night bot", token: Redacted.make("wf_secret") } })
				yield* play.expect(Locator.text("wf_secret")).toExist()
				yield* play.expect(Locator.testId("client-grant-form")).toBeAbsent()
				yield* play.fire(Locator.testId("client-token-done"), "press", press)
				expect(play.root.emitted).toEqual([ClientGrantsEvents.RequestedDismiss()])
			}),
		))

	it("revokes a standing grant after a confirmation; an ended one has nothing to revoke", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ClientGrants, props)
				yield* play.expect(Locator.text("Everywhere you can go · Ends in 5 days · Last call 1 hour ago")).toExist()
				yield* play.expect(Locator.text("Only Lead intake · Ended · No calls yet")).toExist()
				yield* play.expect(Locator.testId("revoke-g0")).toBeAbsent()
				yield* play.fire(Locator.testId("revoke-g1"), "press", press)
				yield* play.expect(Locator.text("Revoke Editor on my laptop? Its token stops working at once.")).toExist()
				yield* play.fire(Locator.testId("confirm-revoke-g1"), "press", press)
				expect(play.root.emitted).toEqual([ClientGrantsEvents.RequestedRevoke({ id: "g1" })])
			}),
		))
})
