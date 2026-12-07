import * as Native from "@effect/ui-native/Native"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, it } from "vitest"
import type { TerminalEntry } from "../../src/domain/Terminal.ts"
import { Terminal } from "../../src/native/Terminal.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { run } from "./native.ts"

// The terminal on a phone: commands, output without its escapes, and the exit that failed.

const entries: ReadonlyArray<TerminalEntry> = [
	{ id: "1", command: "bun test", output: [{ text: "\x1b[32m✓\x1b[0m delivers once\n" }, { text: "Expected 3 calls\n", error: true }], exitCode: 1 },
	{ id: "2", output: Array.from({ length: 30 }, (_, i) => ({ text: `line ${i}\n` })) },
]

const Screen = Native.component({
	name: "Screen",
	props: Schema.Struct({ empty: Schema.Boolean }),
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: {},
	view: (h) => Terminal(h, { label: "Terminal", entries: h.props.empty ? [] : entries, maxLines: 10 }),
})

describe("terminal on native", () => {
	it("shows commands and their output without escapes, and a failed exit", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Screen, { empty: false })
			yield* play.expect(Locator.text("bun test")).toExist()
			yield* play.expect(Locator.text("delivers once")).toExist()
			yield* play.expect(Locator.text("Exited with 1")).toExist()
			yield* play.expect(Locator.text("20 earlier lines")).toExist()
		})))

	it("says nothing has run yet", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Screen, { empty: true })
			yield* play.expect(Locator.text("Nothing has run yet")).toExist()
		})))
})
