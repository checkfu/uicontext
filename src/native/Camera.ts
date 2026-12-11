import * as Native from "@effect/ui-native/Native"
import { Effect } from "effect"

// The phone's own camera, live, in a view: what a call shows in the reader's tile. It draws through
// expo-camera's view (`npx expo install expo-camera`, which the registry installs with this file),
// named to Fabric directly, and asks for the camera through Expo's module host, so the kit imports
// no Expo package. An app built without it has no camera view: `hasCamera()` says so, and a piece
// keeps showing a face instead.
//
//   hasCamera() && CameraPreview(h, { facing: "front", style: { width: 120, height: 160 }, onFailed: (message) => Msg.CameraFailed({ message }) })
//
// Ask first, from a Command: `askCamera` answers whether the reader let the app use it.

/** The view expo-camera registers. */
export const cameraViewName = "ViewManagerAdapter_ExpoCamera"

/** Whether the app was built with a camera view. */
export const hasCamera = (): boolean =>
	(globalThis as { __nativeComponentRegistry__hasComponent?: (name: string) => boolean }).__nativeComponentRegistry__hasComponent?.(cameraViewName) === true

interface CameraModule {
	readonly requestCameraPermissionsAsync?: (() => Promise<{ readonly granted: boolean; readonly canAskAgain?: boolean }>) | undefined
}
const cameraModule = (): CameraModule | undefined =>
	(globalThis as { readonly expo?: { readonly modules?: { readonly ExpoCamera?: CameraModule } } }).expo?.modules?.ExpoCamera

/**
 * Whether the reader lets the app use the camera: the system asks the first time. "blocked" once
 * they've said no and the system won't ask again (only Settings can turn it on); "missing" without
 * the camera module, such as a phone preview in a browser, which shows the camera as it can.
 */
export type CameraAnswer = "granted" | "denied" | "blocked" | "missing"

export const askCamera: Effect.Effect<CameraAnswer> = /* @__PURE__ */ Effect.suspend(() => {
	const ask = cameraModule()?.requestCameraPermissionsAsync
	if (ask === undefined) return Effect.succeed<CameraAnswer>("missing")
	return Effect.tryPromise(() => ask()).pipe(
		Effect.map((r): CameraAnswer => (r.granted ? "granted" : r.canAskAgain === false ? "blocked" : "denied")),
		Effect.orElseSucceed((): CameraAnswer => "denied"),
	)
})

interface CameraViewEvents {
	/** the camera couldn't start: taken by another app, or not allowed */
	readonly failed: { readonly message: string }
}

const view = /* @__PURE__ */ Native.defineView(() => new Native.Element<any, never, CameraViewEvents, "cameraPreview">("cameraPreview"), {
	viewName: cameraViewName,
	// what expo-camera's own component always passes: no flash, no barcode scanning, no sound
	defaults: { flashMode: "off", mute: true, autoFocus: "off", barcodeScannerEnabled: false, animateShutter: false },
	events: {
		topMountError: (n, payload, host) => host.fire(n, "failed", { message: String((payload as { readonly message?: unknown } | undefined)?.message ?? "") }),
	},
})

export interface CameraPreviewOptions<M> {
	/** which camera: the one facing the reader by default */
	readonly facing?: "front" | "back" | undefined
	/** the view's box; the picture fills it, cropped */
	readonly style?: object | undefined
	/** the camera couldn't start; `message` is the system's, for a log, not the reader */
	readonly onFailed?: ((message: string) => M) | undefined
	readonly testID?: string | undefined
}

/** The camera, live: the front camera mirrored, as the reader sees themselves in a mirror. */
export const CameraPreview = <M>(_h: unknown, options: CameraPreviewOptions<M> = {}) => {
	const facing = options.facing ?? "front"
	const camera = (view as Native.Element<M, never, CameraViewEvents, "cameraPreview">)
		.props({ facing, mirror: facing === "front", active: true })
		.prop("testID", options.testID)
		.prop("importantForAccessibility", "no-hide-descendants")
	const styled = options.style === undefined ? camera : camera.style(options.style)
	const onFailed = options.onFailed
	return onFailed === undefined ? styled : styled.on("failed", ({ message }) => onFailed(message))
}
