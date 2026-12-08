import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { AccessRequestEvents } from "../../src/AccessRequest.core.ts"
import { AccessRequest } from "../../src/native/AccessRequest.ts"
import { role, run } from "./native.ts"

// Asking for access on a phone: the browser's core (../../src/AccessRequest.core.ts), by touch.

const press = { x: 0, y: 0 }
const roles = [{ value: "view", label: "Can view" }, { value: "edit", label: "Can edit" }]

describe("access request on native", () => {
	it("asks for the picked role", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AccessRequest, { roles, defaultRole: "edit", status: "none" })
				yield* play.expect(Locator.text("You can’t open this")).toExist()
				yield* play.fire(Locator.testId("access-request-send"), "press", press)
				expect(play.root.emitted).toEqual([AccessRequestEvents.RequestedAccess({ role: "edit", note: "" })])
			}),
		))

	it("says a request waits, with no form to send another", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AccessRequest, { roles, status: "asked", asked: "view" })
				yield* play.expect(Locator.text("You asked for “Can view”. It opens for you once someone who manages it says yes.")).toExist()
				yield* play.expect(role("button", { name: "Request access" })).toBeAbsent()
			}),
		))
})
