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

// a hundred thousand lines of test output
const huge: ReadonlyArray<TerminalEntry> = [{ id: "big", command: "bun test", output: [{ text: Array.from({ length: 100_000 }, (_, i) => `case ${i}`).join("\n") }], exitCode: 0 }]

const Screen = Native.component({
	name: "Screen",
	props: Schema.Struct({ empty: Schema.Boolean, huge: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: {},
	view: (h) => h.props.huge === true
		? Terminal(h, { label: "Terminal", entries: huge, scroll: true })
		: Terminal(h, { label: "Terminal", entries: h.props.empty ? [] : entries, maxLines: 10 }),
})

describe("terminal on native", () => {
	it("shows commands and their output without escapes, and a failed exit", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Screen, { empty: false })
			yield* play.expect(Locator.text("bun test", { exact: false })).toExist()
			yield* play.expect(Locator.text("delivers once", { exact: false })).toExist()
			yield* play.expect(Locator.text("Exited with 1")).toExist()
			yield* play.expect(Locator.text("20 earlier lines")).toExist()
		})))

	it("as its own scroll, opens at the newest line and draws only the lines near it", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Screen, { empty: false, huge: true })
			yield* play.expect(Locator.text("case 99999")).toExist()
			yield* play.expect(Locator.text("case 0", { exact: false })).toBeAbsent()
			yield* play.expect(Locator.text("case 99000", { exact: false })).toBeAbsent()
		})))

	it("says nothing has run yet", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Screen, { empty: true })
			yield* play.expect(Locator.text("Nothing has run yet")).toExist()
		})))
})
