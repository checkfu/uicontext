import * as Native from "@effect/ui-native/Native"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { CopyActions, CopyActionsEvents, type CopyActionsProps } from "../../src/native/CopyActions.ts"
import { role, run } from "./native.ts"

// Copy actions on a phone: the browser's core (../../src/CopyActions.core.ts), by touch. The view
// takes the core's props, so its parity is the core's: test/hosts/native-parity.test.ts checks it
// uses each one through scripts/hosts.ts.

const press = { x: 0, y: 0 }

// the phone's own Clipboard module, as the device has it
const device = (setString: (text: string) => void) =>
	Layer.succeed(Native.Device, { os: "ios", on: () => () => {}, module: (name: string) => (name === "Clipboard" ? { setString } : undefined), blur: () => {}, color: (c: unknown) => c } as Native.Device)

const props: CopyActionsProps = {
	label: "Copy",
	items: [
		{ id: "link", label: "Copy link", value: "https://help.lumen.example/tickets/T-4821", icon: "link" },
		{ id: "number", label: "Copy ticket number", value: "T-4821", icon: "tag", keys: { key: ".", mod: true } },
	],
}

describe("copy actions on native", () => {
	it("copies the pressed value, says so, and emits Copied", () => {
		const copied: Array<string> = []
		return run(
			Effect.gen(function* () {
				const play = yield* Play.make(CopyActions, props)
				yield* play.expect(role("group", { name: "Copy" })).toExist()
				yield* play.fire(role("button", { name: "Copy ticket number" }), "press", press)
				yield* play.expect(role("button", { name: "Copied" })).toExist()
				yield* play.expect(role("button", { name: "Copy link" })).toExist()
				expect(copied).toEqual(["T-4821"])
				expect(play.root.emitted).toEqual([CopyActionsEvents.Copied({ id: "number", value: "T-4821" })])
			}).pipe(Effect.provide(device((text) => copied.push(text)))),
		)
	})

	it("reads out that it couldn't copy, and asks the app to toast it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(CopyActions, props)
				yield* play.fire(Locator.testId("copy-link"), "press", press)
				yield* play.expect(role("alert", { name: "Couldn't copy" })).toExist()
				expect(play.root.emitted.map((e) => e._tag)).toEqual(["CopyFailed"])
			}).pipe(Effect.provide(device(() => { throw new Error("denied") }))),
		))
})
