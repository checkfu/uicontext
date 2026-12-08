import assert from "node:assert/strict"
import { cp, mkdir, readFile, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { entryOf, makeNativeApp, run } from "../native-app.ts"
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

// each template's entry registers its app; the capture copy exports it instead, so one entry can pick
for (const name of templates) {
	const source = await readFile(join(app, entryOf(name)), "utf8")
	assert.equal(source.split("NativeApp.register(").length, 2, `${name}'s entry registers one app`)
	await writeFile(join(app, entryOf(name).replace(/main\.ts$/u, "capture.ts")), `${source.replace("NativeApp.register(", "export const app = keep(")}\nfunction keep<A>(app: A): A {\n\treturn app\n}\n`)
}
await writeFile(join(app, "index.js"), [
	`import * as Linking from "@effect/ui-native/kit/Linking"`,
	`import * as NativeApp from "@effect/ui-native/NativeApp"`,
	`import { Effect, Layer, Option } from "effect"`,
	...templates.map((name, i) => `import { app as app${i} } from "./${entryOf(name).replace(/main\.ts$/u, "capture.ts")}"`),
	`const apps = { ${templates.map((name, i) => `${JSON.stringify(name)}: app${i}`).join(", ")} }`,
	`const pick = (url) => apps[url.replace(/^[a-z]+:\\/\\//u, "").split(/[/?#]/u)[0]] ?? app0`,
	`NativeApp.register(Layer.unwrap(Linking.initialURL.pipe(Effect.map(Option.getOrElse(() => "")), Effect.orElseSucceed(() => ""), Effect.map(pick))))`,
	"",
].join("\n"))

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
