import * as Native from "@effect/ui-native/Native"
import { TestDevice } from "@effect/ui-native/testing"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { Prose } from "../../src/native/Prose.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { role, styleOf } from "./native.ts"

// Markdown on a phone: the marks become the platform's own text styles, lists and blocks, and a link
// opens in the app that handles it.

const reply = [
	"Use **sum** as a window function, see [the docs](https://example.com/window):",
	"",
	"```sql",
	"select sum(orders) over (order by day)",
	"```",
	"",
	"3. Order by day",
	"4. Add `partition by`",
	"",
	"- [x] Written",
	"- [ ] Reviewed",
	"",
	"| Plan | Price |",
	"|---|---|",
	"| Team | $12 |",
].join("\n")

const Host = Native.component({
	name: "Host",
	props: Schema.Struct({ text: Schema.String }),
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => Prose(h, { props: { text: h.props.text } }),
})

const play = <A, E>(text: string, journey: (play: Play.Play<unknown, unknown, unknown, unknown>, device: TestDevice.TestDevice) => Effect.Effect<A, E, unknown>) =>
	Effect.gen(function* () {
		const device = yield* TestDevice.TestDevice
		const played = yield* Play.make(Host, { text })
		return yield* journey(played as never, device)
	}).pipe(
		(effect) => effect as Effect.Effect<A, E, Scope.Scope | TestHost.TestHost | TestDevice.TestDevice>,
		Effect.scoped,
		Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))),
		Effect.runPromise,
	)

describe("Prose on a phone", () => {
	it("draws the marks, not the characters", () =>
		play(reply, (p) =>
			Effect.gen(function* () {
				const root = p.root.container
				const all = Locator.textOf(root)
				expect(all).not.toContain("**")
				expect(all).not.toContain("```")
				expect(all).toContain("select sum(orders) over (order by day)")
				yield* p.expect(role("link", { name: "the docs" })).toExist()
				yield* p.expect(Locator.text("3.")).toExist()
				yield* p.expect(Locator.text("4.")).toExist()
				yield* p.expect(Locator.make("done box", (r) => Locator.elements(r).filter((n) => n.props?.accessibilityLabel === "Done"))).toExist()
				yield* p.expect(Locator.make("open box", (r) => Locator.elements(r).filter((n) => n.props?.accessibilityLabel === "Not done"))).toExist()
				yield* p.expect(role("link", { name: "the docs" })).toExist()
				yield* p.expect(Locator.text("Price")).toExist()
				yield* p.expect(Locator.text("$12")).toExist()
				expect(all).not.toContain("|---|")
				const bold = Locator.elements(root).find((n) => Locator.textOf(n) === "sum" && styleOf(n)["fontWeight"] !== undefined)
				expect(bold).toBeDefined()
				// inline code's padding can't wrap away from it, so a line never ends on an empty chip
				const code = Locator.elements(root).find((n) => Locator.textOf(n).includes("partition by") && styleOf(n)["backgroundColor"] !== undefined)
				expect(code === undefined ? "" : Locator.textOf(code)).toBe("\u202Fpartition by\u202F")
			})))

	it("opens a link in the app that handles it", () =>
		play(reply, (p, device) =>
			Effect.gen(function* () {
				yield* p.fire(role("link", { name: "the docs" }), "press", { x: 0, y: 0 })
				yield* Effect.sleep(5)
				expect(device.log()).toContainEqual({ _tag: "OpenURL", url: "https://example.com/window" })
			})))

	it("shows markup it doesn't read as written", () =>
		play("<b>hi</b> there", (p) => p.expect(Locator.text("<b>hi</b> there")).toExist()))
})
