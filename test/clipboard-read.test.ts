import * as Native from "@effect/ui-native/Native"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { Clipboard, readClipboard } from "../src/Clipboard.ts"
import { deviceClipboard } from "../src/native/Clipboard.ts"

describe("reading the clipboard", () => {
	const device = (module: unknown) => Layer.succeed(Native.Device, { os: "ios", on: () => () => {}, module: (name: string) => (name === "Clipboard" ? module : undefined), blur: () => {}, color: (c: unknown) => c } as unknown as Native.Device)

	it("reads the phone's clipboard through its module", async () => {
		const text = await readClipboard.pipe(Effect.provide(deviceClipboard), Effect.provide(device({ getString: () => Promise.resolve("<svg/>") })), Effect.runPromise)
		expect(text).toBe("<svg/>")
	})

	it("fails where the clipboard can't be read", async () => {
		const exit = await readClipboard.pipe(Effect.provide(Layer.succeed(Clipboard, { write: () => Effect.void })), Effect.exit, Effect.runPromise)
		expect(exit._tag).toBe("Failure")
	})
})
