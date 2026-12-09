import * as Native from "@effect/ui-native/Native"
import { Effect, Layer } from "effect"
import { browserClipboard } from "../BrowserClipboard.ts"
import { Clipboard, ClipboardUnavailable } from "../Clipboard.ts"

// The phone's clipboard: React Native's own Clipboard module on iOS and Android, so an app adds no
// package. Where the device has none, such as a preview drawn in a browser, it falls back to the
// browser's. Native pieces that copy provide it themselves:
//
//   MyPiece.pipe(Component.provide(deviceClipboard))
//
// A test fakes it the way it fakes any device module: a `Native.Device` whose `module("Clipboard")`
// records `setString` and answers `getString`.

export const deviceClipboard: Layer.Layer<never> = /* @__PURE__ */ Layer.succeed(Clipboard, {
	write: (text) =>
		Native.Device.use((device) => {
			const module = device.module("Clipboard") as { readonly setString?: (text: string) => void } | undefined
			if (module?.setString === undefined) return browserClipboard.write(text)
			return Effect.try({ try: () => module.setString!(text), catch: (cause) => new ClipboardUnavailable({ cause }) })
		}),
	read: () =>
		Native.Device.use((device) => {
			const module = device.module("Clipboard") as { readonly getString?: () => Promise<string> } | undefined
			if (module?.getString === undefined) return browserClipboard.read!()
			return Effect.tryPromise({ try: () => module.getString!(), catch: (cause) => new ClipboardUnavailable({ cause }) })
		}),
}) as Layer.Layer<never>
