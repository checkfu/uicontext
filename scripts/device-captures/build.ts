import assert from "node:assert/strict"
import { cp, mkdir, readFile, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { makeNativeApp, pickerEntry, run } from "../native-app.ts"
import { bundleId, scheme } from "../../www/src/deviceCaptures.ts"

// Builds the capture app for one platform: every template's native app in one release build,
// picking the template from the link that opens it (`uicapture://crm`). Writes the built app and
// the template list to --out.

const { values } = parseArgs({ options: { platform: { type: "string" }, out: { type: "string" }, work: { type: "string" } } })
const platform = values.platform
assert(platform === "ios" || platform === "android", "Pass --platform ios or android.")
const out = resolve(values.out ?? "captures-build")
const work = resolve(values.work ?? "captures-app")
await mkdir(work, { recursive: true })
await mkdir(out, { recursive: true })

const { app, templates } = await makeNativeApp(work)

// one entry holds every template and opens the one it's asked for, with the sample data it's asked
// for. iOS asks through the app's defaults (`captureTemplate`, `captureFixture`), since the simulator
// puts up a prompt before any link opens an app; Android through the link that starts it
// (`uicapture://crm`, `uicapture://team-chat?fixture=huge`)
await writeFile(join(app, "index.js"), await pickerEntry(app, templates, [
	`Native.Device.useSync((d) => d.module("SettingsManager")?.getConstants?.()?.settings ?? {}).pipe(`,
	`Effect.flatMap((settings) => typeof settings.captureTemplate === "string" ? Effect.succeed(\`\${settings.captureTemplate}?fixture=\${settings.captureFixture ?? ""}\`) :`,
	`Linking.initialURL.pipe(Effect.orElseSucceed(() => Option.none()),`,
	`Effect.flatMap((url) => Option.isSome(url) ? Effect.succeed(url.value) : Stream.runHead(Linking.urls).pipe(Effect.map(Option.getOrElse(() => "")))))),`,
	`Effect.map((url) => {`,
	`const [path, query = ""] = url.replace(/^[a-z]+:\\/\\//u, "").split("?");`,
	`launchWithFixture(new URLSearchParams(query).get("fixture") || null);`,
	`return path.split(/[/#]/u)[0] }))`,
].join(" "), [
	`import * as Linking from "@effect/ui-native/kit/Linking"`,
	`import * as Native from "@effect/ui-native/Native"`,
	`import { Option, Stream } from "effect"`,
	`import { launchWithFixture } from "./src/ui/uicontext/components/templates/shared/sample.ts"`,
]))

const config = JSON.parse(await readFile(join(app, "app.json"), "utf8")) as { expo: Record<string, unknown> }
config.expo = { ...config.expo, name: "Captures", slug: "captures", scheme, ios: { ...(config.expo["ios"] as object), bundleIdentifier: bundleId }, android: { ...(config.expo["android"] as object), package: bundleId } }
await writeFile(join(app, "app.json"), JSON.stringify(config, null, 2))
run(app, "npx", ["expo", "prebuild", "--platform", platform, "--no-install"])

if (platform === "ios") {
	run(join(app, "ios"), "pod", ["install"])
	run(join(app, "ios"), "xcodebuild", [
		"-workspace", "Captures.xcworkspace", "-scheme", "Captures", "-configuration", "Release",
		"-sdk", "iphonesimulator", "-destination", "generic/platform=iOS Simulator", "-derivedDataPath", join(work, "derived"),
		"CODE_SIGNING_ALLOWED=NO", "build",
	])
	await cp(join(work, "derived/Build/Products/Release-iphonesimulator/Captures.app"), join(out, "Captures.app"), { recursive: true })
} else {
	// Expo's template signs a release build with the debug key, which an emulator installs
	run(join(app, "android"), "./gradlew", ["assembleRelease", "--no-daemon", "-PreactNativeArchitectures=x86_64"])
	await cp(join(app, "android/app/build/outputs/apk/release/app-release.apk"), join(out, "captures.apk"))
}
await writeFile(join(out, "templates.json"), JSON.stringify(templates))
console.log(`Built the capture app for ${platform} with ${templates.length} templates`)
