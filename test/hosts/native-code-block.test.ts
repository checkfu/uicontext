import * as Native from "@effect/ui-native/Native"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { CodeBlock } from "../../src/native/CodeBlock.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { role, run } from "./native.ts"

// The code block on a phone: a tab per platform, and Copy takes the one showing.

const Harness = Native.component({
	name: "CodeBlockHarness",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		CodeBlock(h, {
			props: {
				language: "sh",
				tabs: [
					{ label: "macOS", code: "brew install relay" },
					{ label: "Windows", code: "winget install Relay" },
				],
			},
		}),
})

describe("native code block", () => {
	it("switches the code and what Copy takes with a tap on a tab", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Harness, {})
				yield* play.expect(Locator.text("brew install relay")).toExist()
				yield* play.expect(role("button", { name: "Copy command (macOS)" })).toExist()
				yield* play.fire(role("button", { name: "Windows" }), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.text("winget install Relay")).toExist()
				yield* play.expect(Locator.text("brew install relay")).toBeAbsent()
				yield* play.expect(role("button", { name: "Copy command (Windows)" })).toExist()
				expect(true).toBe(true)
			}),
		))
})
