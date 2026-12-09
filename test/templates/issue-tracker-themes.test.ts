import { Effect, Fiber, Layer } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { rankedThemes } from "../../src/templates/issue-tracker/domain/Themes.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"
import { Themes } from "../../src/templates/issue-tracker/services/Themes.ts"
import { Credits } from "../../src/templates/issue-tracker/services/Credits.ts"

// Customer feedback themes: the finder proposes, a person decides, and requests that fit a confirmed
// theme wait as suggestions.

const run = <A, E>(effect: Effect.Effect<A, E, Themes | Issues | Credits | TestClock.TestClock>) =>
	effect.pipe(
		Effect.provide(Themes.sample.pipe(Layer.provideMerge(Layer.mergeAll(Issues.sample, Credits.sample)))),
		Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
		Effect.runPromise,
	)

const find = Effect.gen(function* () {
	const themes = yield* Themes
	const fiber = yield* Effect.forkChild(themes.find)
	yield* TestClock.adjust("2 seconds")
	return yield* Fiber.join(fiber)
})

describe("issue tracker: feedback themes", () => {
	it("proposes a theme where two requests agree, and ranks them by demand", () =>
		run(Effect.gen(function* () {
			const themes = yield* Themes
			const issues = yield* Issues
			expect(yield* find).toBe(3)
			const book = yield* themes.book
			expect(book.themes.map((t) => t.stage)).toEqual(["proposed", "proposed", "proposed"])
			const ranked = rankedThemes(book.themes, yield* issues.customers)
			expect(ranked[0]!.theme.name).toBe("Rate limits and retries")
			expect(ranked[0]!.demand).toMatchObject({ requests: 3, customers: 2 })
			// the API docs request agrees with nothing, so it stays out; a second look finds nothing new
			expect(yield* find).toBe(0)
		})))

	it("confirms, renames, merges and dismisses; suggests a new request for a confirmed theme", () =>
		run(Effect.gen(function* () {
			const themes = yield* Themes
			const issues = yield* Issues
			yield* find
			const [limits, cards, printing] = (yield* themes.book).themes
			yield* themes.change({ _tag: "Confirm", theme: limits!.id })
			expect((yield* Effect.flip(themes.change({ _tag: "Rename", theme: limits!.id, name: " ", summary: "" }))).reason).toBe("Name the theme.")
			yield* themes.change({ _tag: "Rename", theme: limits!.id, name: "Retries", summary: "Tell clients when to try again." })
			yield* themes.change({ _tag: "Merge", theme: printing!.id, into: cards!.id })
			yield* themes.change({ _tag: "Dismiss", theme: cards!.id })
			expect((yield* themes.book).themes.map((t) => t.name)).toEqual(["Retries"])
			yield* issues.addRequest({ issue: "PLT-42", customer: "lumen", body: "Webhooks should retry when our endpoint is down." })
			const [suggested] = (yield* themes.book).suggestions
			expect(suggested).toMatchObject({ theme: limits!.id })
			yield* themes.change({ _tag: "Accept", request: suggested!.request, theme: limits!.id })
			const after = yield* themes.book
			expect(after.suggestions).toEqual([])
			expect(after.themes[0]!.requests).toContain(suggested!.request)
		})))
})
