import * as Native from "@effect/ui-native/Native"
import { Effect, Layer } from "effect"
import { browserClipboard } from "../BrowserClipboard.ts"
import { Clipboard, ClipboardUnavailable } from "../Clipboard.ts"

// The phone's clipboard: the community clipboard module (@react-native-clipboard/clipboard, a
// TurboModule named RNCClipboard), or React Native's own Clipboard on versions that still ship one.
// Where the device has neither, such as a preview drawn in a browser, it falls back to the browser's. Native pieces that copy provide it themselves:
//
//   MyPiece.pipe(Component.provide(deviceClipboard))
//
// A test fakes it the way it fakes any device module: a `Native.Device` whose `module("Clipboard")`
// records `setString` and answers `getString`.

type ClipboardModule = { readonly setString?: (text: string) => void; readonly getString?: () => Promise<string> }
const clipboardOf = (device: Native.Device["Service"]): ClipboardModule | undefined =>
	(device.module("RNCClipboard") as ClipboardModule | undefined) ?? (device.module("Clipboard") as ClipboardModule | undefined)

export const deviceClipboard: Layer.Layer<never> = /* @__PURE__ */ Layer.succeed(Clipboard, {
	write: (text) =>
		Native.Device.use((device) => {
			const module = clipboardOf(device)
			if (module?.setString === undefined) return browserClipboard.write(text)
			return Effect.try({ try: () => module.setString!(text), catch: (cause) => new ClipboardUnavailable({ cause }) })
		}),
	read: () =>
		Native.Device.use((device) => {
			const module = clipboardOf(device)
			if (module?.getString === undefined) return browserClipboard.read!()
			return Effect.tryPromise({ try: () => module.getString!(), catch: (cause) => new ClipboardUnavailable({ cause }) })
		}),
}) as Layer.Layer<never>
