import { Effect, Schema, Stream } from "effect"
import { Mount } from "effect/ui"
import { describe, expect, it } from "vitest"
import { leaveMount } from "../../src/templates/shared/native/leave.ts"

// The phone's save on leave: what's unsaved as the screen goes is saved, the latest of it, and nothing
// when nothing is waiting.

const State = Schema.Struct({ id: Schema.String, text: Schema.NullOr(Schema.String) })

const leaving = (steps: ReadonlyArray<typeof State.Type>) =>
	Effect.gen(function* () {
		const saved: Array<string> = []
		const mount = leaveMount("Test.SaveOnLeave", State, ({ id, text }) => (text === null ? null : { id, text }), ({ id, text }) => Effect.sync(() => saved.push(`${id}:${text}`)))
		yield* Effect.scoped(Effect.gen(function* () {
			yield* Effect.forkScoped(Mount.run(mount, { node: null, args: steps[0]!, changes: Stream.fromIterable(steps.slice(1)), send: () => Effect.void }))
			// let the mount start and read every change before the screen goes
			yield* Effect.yieldNow
			yield* Effect.yieldNow
		}))
		yield* Effect.yieldNow
		return saved
	})

describe("save on leave, on a phone", () => {
	it("saves the latest unsaved state as the screen goes", async () => {
		const saved = await Effect.runPromise(leaving([{ id: "WEB-1", text: null }, { id: "WEB-1", text: "Typ" }, { id: "WEB-1", text: "Typed" }]))
		expect(saved).toEqual(["WEB-1:Typed"])
	})

	it("saves nothing when nothing is waiting", async () => {
		const saved = await Effect.runPromise(leaving([{ id: "WEB-1", text: "Typed" }, { id: "WEB-1", text: null }]))
		expect(saved).toEqual([])
	})
})
