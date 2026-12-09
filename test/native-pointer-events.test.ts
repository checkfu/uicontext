import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

// The native setup's config plugin: writes the pointer-events switch pinch needs into the native
// projects Expo makes, once.
const plugin = createRequire(import.meta.url)("../registry/native-setup/pointer-events.cjs") as {
	readonly withIosLine: (source: string) => string
	readonly withAndroidLine: (source: string) => string
}

const appDelegate = `public class AppDelegate: ExpoAppDelegate {
  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}
`

const mainApplication = `class MainApplication : Application(), ReactApplication {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }
}
`

describe("pointer events plugin", () => {
	it("turns pointer events on first thing at launch on iOS, once", () => {
		const once = plugin.withIosLine(appDelegate)
		expect(once).toContain(") -> Bool {\n    RCTSetDispatchW3CPointerEvents(true)\n    let delegate")
		expect(plugin.withIosLine(once)).toBe(once)
	})

	it("turns pointer events on first thing in onCreate on Android, once", () => {
		const once = plugin.withAndroidLine(mainApplication)
		expect(once).toContain("onCreate() {\n    com.facebook.react.config.ReactFeatureFlags.dispatchPointerEvents = true\n    super.onCreate()")
		expect(plugin.withAndroidLine(once)).toBe(once)
	})

	it("says where it couldn't find the place to write", () => {
		expect(() => plugin.withAndroidLine("class X {}")).toThrow(/onCreate/u)
	})
})
