// An Expo config plugin: turns on React Native's pointer events before the app starts, on iOS and
// Android, so a canvas can tell two fingers apart and pinch. List it in app.json's "plugins" and
// it's written into the native projects each time they're made (`expo prebuild`, `expo run:*`).
const IOS = "RCTSetDispatchW3CPointerEvents(true)"
const ANDROID = "com.facebook.react.config.ReactFeatureFlags.dispatchPointerEvents = true"

/** AppDelegate.swift with pointer events on as launch starts; unchanged if they already are. */
const withIosLine = (source) => {
	if (source.includes(IOS)) return source
	const start = /didFinishLaunchingWithOptions[\s\S]*?->\s*Bool\s*\{\n/u.exec(source)
	if (start === null) throw new Error("pointer-events: no application(_:didFinishLaunchingWithOptions:) in AppDelegate.swift")
	const at = start.index + start[0].length
	return `${source.slice(0, at)}    ${IOS}\n${source.slice(at)}`
}

/** MainApplication.kt with pointer events on as onCreate starts; unchanged if they already are. */
const withAndroidLine = (source) => {
	if (source.includes(ANDROID)) return source
	const start = /override fun onCreate\(\)\s*\{\n/u.exec(source)
	if (start === null) throw new Error("pointer-events: no onCreate() in MainApplication.kt")
	const at = start.index + start[0].length
	return `${source.slice(0, at)}    ${ANDROID}\n${source.slice(at)}`
}

const withPointerEvents = (config) => {
	const { withAppDelegate, withMainApplication } = require("expo/config-plugins")
	return withMainApplication(
		withAppDelegate(config, (c) => {
			if (c.modResults.language === "swift") c.modResults.contents = withIosLine(c.modResults.contents)
			return c
		}),
		(c) => {
			if (c.modResults.language === "kt") c.modResults.contents = withAndroidLine(c.modResults.contents)
			return c
		},
	)
}

module.exports = withPointerEvents
module.exports.withIosLine = withIosLine
module.exports.withAndroidLine = withAndroidLine
