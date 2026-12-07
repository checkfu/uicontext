import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Redacted, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { MembersEvents, type MembersProps } from "../../src/Members.core.ts"
import { Members } from "../../src/native/Members.ts"
import { role } from "./native.ts"

// Family F on a phone: the stateful pieces that share a core with the browser, driven by touch.

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
	effect.pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise)

const press = { x: 0, y: 0 }

const members: MembersProps = {
	people: [
		{ id: "u1", name: "Ana Lima", kind: "person", email: "ana@example.com", role: "owner" },
		{ id: "u2", name: "Bo Chen", kind: "person", email: "bo@example.com", role: "member" },
		{ id: "u3", name: "Cy Park", kind: "person", role: "member", gone: "Removed" },
	],
	roles: [
		{ value: "owner", label: "Owner" },
		{ value: "admin", label: "Admin", description: "Manages people and billing" },
		{ value: "member", label: "Member" },
	],
	me: "u1",
	editable: ["u2"],
	removable: ["u1", "u2"],
	removeNote: "Their work goes to you.",
	invitations: [{ id: "i1", email: "di@example.com", role: "member", sent: "Sent Nov 28" }],
	invite: { roles: ["member", "admin"], note: "A link works once, for a week." },
}

describe("members on native", () => {
	it("changes a role from a sheet, and removes someone only after Keep or Remove", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Members, members)
				yield* play.expect(Locator.text("Ana Lima (you)")).toExist()
				yield* play.expect(Locator.text("2 members")).toExist()
				// you can't remove yourself here, and Cy is gone
				yield* play.expect(Locator.testId("remove-u1")).toBeAbsent()
				yield* play.fire(role("button", { name: "Bo Chen's role: Member" }), "press", press)
				yield* play.expect(Locator.text("Manages people and billing")).toExist()
				yield* play.fire(role("radio", { name: "Admin" }), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedRole({ person: "u2", role: "admin" }))
				yield* play.expect(Locator.text("Manages people and billing")).toBeAbsent()
				yield* play.fire(Locator.testId("remove-u2"), "press", press)
				yield* play.expect(Locator.text("Their work goes to you.")).toExist()
				yield* play.fire(role("button", { name: "Keep" }), "press", press)
				yield* play.expect(Locator.text("Their work goes to you.")).toBeAbsent()
				yield* play.fire(Locator.testId("remove-u2"), "press", press)
				yield* play.fire(role("button", { name: "Remove Bo Chen" }), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedRemove({ person: "u2" }))
			}),
		))

	it("invites with a role, resends and revokes, and shows the link once", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Members, { ...members, invitation: Redacted.make("https://example.com/join/abc") })
				yield* play.fire(Locator.testId("invite-email"), "input", { value: "eve@example.com" })
				yield* play.fire(role("button", { name: "Role: Member" }), "press", press)
				yield* play.fire(role("radio", { name: "Admin" }), "press", press)
				yield* play.fire(role("button", { name: "Send invitation" }), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedInvite({ email: "eve@example.com", role: "admin" }))
				yield* play.fire(Locator.testId("resend-i1"), "press", press)
				yield* play.fire(Locator.testId("revoke-i1"), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedResend({ invitation: "i1" }))
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedRevoke({ invitation: "i1" }))
				yield* play.expect(Locator.text("https://example.com/join/abc")).toExist()
				yield* play.expect(role("button", { name: "Share link" })).toExist()
			}),
		))

	it("draws placeholders while people load, and searches a long list", () =>
		run(
			Effect.gen(function* () {
				const loading = yield* Play.make(Members, { ...members, people: null })
				yield* loading.expect(Locator.text("Ana Lima (you)")).toBeAbsent()
				const many = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `Person ${i}`, kind: "person" as const, role: "member" }))
				const play = yield* Play.make(Members, { ...members, people: many })
				yield* play.fire(Locator.testId("member-search"), "input", { value: "person 11" })
				yield* play.expect(Locator.text("1 of 12 match")).toExist()
				yield* play.fire(Locator.testId("member-search"), "input", { value: "zz" })
				yield* play.fire(role("button", { name: "Clear search" }), "press", press)
				yield* play.expect(Locator.text("12 members")).toExist()
			}),
		))
})
