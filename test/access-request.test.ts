import { Story } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { AccessRequest, AccessRequestEvents, type AccessRequestProps } from "../src/AccessRequest.ts"

// Access Request: ask for a role with a note; nothing goes while a request waits or is on its way.

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const roles = [{ value: "view", label: "Can view" }, { value: "comment", label: "Can comment" }, { value: "edit", label: "Can edit" }]
const none: AccessRequestProps = { roles, defaultRole: "edit", status: "none" }

describe("AccessRequest", () => {
	it("asks for the default role, or the one picked, with the note trimmed", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(AccessRequest, none)
				s.send({ _tag: "PressedRequest" })
				expect(s.current.emitted).toEqual([AccessRequestEvents.RequestedAccess({ role: "edit", note: "" })])
				s.emitted(s.current.emitted[0]!)
				s.send({ _tag: "PickedRole", role: "view" }).send({ _tag: "EditedNote", text: "  For the audit  " }).send({ _tag: "PressedRequest" })
				expect(s.current.emitted).toEqual([AccessRequestEvents.RequestedAccess({ role: "view", note: "For the audit" })])
				s.emitted(s.current.emitted[0]!)
			}),
		))

	it("ignores a role it doesn't offer, and keeps a note to its limit", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(AccessRequest, none)
				s.send({ _tag: "PickedRole", role: "owner" }).send({ _tag: "EditedNote", text: "x".repeat(900) })
				expect(s.model.role).toBe(null)
				expect(s.model.note.length).toBe(500)
			}),
		))

	it("sends nothing while a request waits or is on its way; a declined one can go again", () =>
		scoped(
			Effect.gen(function* () {
				const waiting = yield* Story.make(AccessRequest, { ...none, status: "asked", asked: "edit" })
				waiting.send({ _tag: "PressedRequest" })
				expect(waiting.current.emitted).toEqual([])
				const busy = yield* Story.make(AccessRequest, { ...none, pending: true })
				busy.send({ _tag: "PressedRequest" })
				expect(busy.current.emitted).toEqual([])
				const declined = yield* Story.make(AccessRequest, { ...none, status: "declined" })
				declined.send({ _tag: "PressedRequest" })
				expect(declined.current.emitted).toEqual([AccessRequestEvents.RequestedAccess({ role: "edit", note: "" })])
				declined.emitted(declined.current.emitted[0]!)
			}),
		))
})
