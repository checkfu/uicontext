import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { bundleId, scheme, type Scheme } from "../../www/src/deviceCaptures.ts"

// Opens each template in the capture app, in light and in dark, and saves a PNG of the screen: on
// a booted iOS simulator or a running Android emulator. The status bar reads 9:41 with full bars.

const { values } = parseArgs({ options: { platform: { type: "string" }, build: { type: "string" }, out: { type: "string" } } })
const platform = values.platform
assert(platform === "ios" || platform === "android", "Pass --platform ios or android.")
const build = resolve(values.build ?? "captures-build")
const out = resolve(values.out ?? "captures")
await mkdir(out, { recursive: true })
const templates = JSON.parse(await readFile(join(build, "templates.json"), "utf8")) as ReadonlyArray<string>

// a screenshot comes back on stdout, a few megabytes
const sh = (file: string, args: ReadonlyArray<string>) => execFileSync(file, args, { stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 })
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
// a screen settles: its first data, fonts and the entrance motion
const settle = 6000

const ios = {
	setUp: () => {
		sh("xcrun", ["simctl", "install", "booted", join(build, "Captures.app")])
		sh("xcrun", ["simctl", "status_bar", "booted", "override", "--time", "9:41", "--dataNetwork", "wifi", "--wifiBars", "3", "--cellularBars", "4", "--batteryState", "charged", "--batteryLevel", "100"])
	},
	look: (look: Scheme) => sh("xcrun", ["simctl", "ui", "booted", "appearance", look]),
	open: (template: string) => {
		try {
			sh("xcrun", ["simctl", "terminate", "booted", bundleId])
		} catch {
			// it wasn't running
		}
		// the simulator prompts before a link opens an app, so the template goes in the app's defaults
		sh("xcrun", ["simctl", "spawn", "booted", "defaults", "write", bundleId, "captureTemplate", "-string", template])
		// captures show the plain sample, whatever fixture a run by hand left (`captureFixture`)
		sh("xcrun", ["simctl", "spawn", "booted", "defaults", "write", bundleId, "captureFixture", "-string", ""])
		sh("xcrun", ["simctl", "launch", "booted", bundleId])
	},
	shoot: (file: string) => {
		// as on Android: skip a capture of the home screen, with what the app logged
		const running = sh("xcrun", ["simctl", "spawn", "booted", "launchctl", "list"]).toString().includes(bundleId)
		if (!running) {
			console.error(sh("xcrun", ["simctl", "spawn", "booted", "log", "show", "--last", "40s", "--style", "compact", "--predicate", `process == "Captures" OR eventMessage CONTAINS "${bundleId}"`]).toString().split("\n").slice(-120).join("\n"))
			throw new Error("The app isn't running")
		}
		sh("xcrun", ["simctl", "io", "booted", "screenshot", "--type=png", file])
	},
}

const adb = (...args: ReadonlyArray<string>) => sh("adb", args)
const demo = (command: string, ...extras: ReadonlyArray<string>) => adb("shell", "am", "broadcast", "-a", "com.android.systemui.demo", "-e", "command", command, ...extras)
const android = {
	setUp: () => {
		adb("install", "-r", join(build, "captures.apk"))
		adb("shell", "settings", "put", "global", "sysui_demo_allowed", "1")
		demo("enter")
		demo("clock", "-e", "hhmm", "0941")
		demo("battery", "-e", "level", "100", "-e", "plugged", "false")
		demo("network", "-e", "wifi", "show", "-e", "level", "4")
		demo("network", "-e", "mobile", "show", "-e", "level", "4", "-e", "datatype", "none")
		demo("notifications", "-e", "visible", "false")
	},
	look: (look: Scheme) => adb("shell", "cmd", "uimode", "night", look === "dark" ? "yes" : "no"),
	open: (template: string) => {
		adb("shell", "am", "force-stop", bundleId)
		console.log(adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", `${scheme}://${template}`, "-p", bundleId).toString().trim())
	},
	shoot: async (file: string) => {
		// a slow emulator can put up an "isn't responding" dialog: close it before the capture
		try {
			adb("shell", "am", "broadcast", "-a", "android.intent.action.CLOSE_SYSTEM_DIALOGS")
		} catch {
			// the shell may not be allowed to; the capture goes ahead
		}
		// a capture of the home screen is worse than none: skip it with what the app logged
		const front = adb("shell", "dumpsys", "activity", "activities").toString().split("\n").find((line) => line.includes("mResumedActivity") || line.includes("topResumedActivity")) ?? ""
		if (!front.includes(bundleId)) {
			console.error(adb("logcat", "-d", "-s", "AndroidRuntime:E", "ReactNativeJS:V", "ReactNative:V", "ActivityTaskManager:I", "SoLoader:V").toString().split("\n").slice(-150).join("\n"))
			throw new Error(`The app isn't in front: ${front.trim()}`)
		}
		await writeFile(file, adb("exec-out", "screencap", "-p"))
	},
}

// a template that doesn't open is reported and skipped, so the others still publish; the job fails
// at the end, naming it
const failed: Array<string> = []
const device = platform === "ios" ? ios : android
device.setUp()
for (const look of ["light", "dark"] as const) {
	device.look(look)
	await wait(1500)
	for (const template of templates) {
		try {
			device.open(template)
			await wait(settle)
			await device.shoot(join(out, `${template}-${platform}-${look}.png`))
			console.log(`Captured ${template} on ${platform} in ${look}`)
		} catch (error) {
			console.error(`::error::${template} on ${platform} in ${look}: ${error instanceof Error ? error.message : String(error)}`)
			failed.push(`${template} (${look})`)
		}
	}
}
assert(failed.length === 0, `Didn't open on ${platform}: ${failed.join(", ")}`)
