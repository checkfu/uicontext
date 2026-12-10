import assert from "node:assert/strict"
import { execFileSync, spawn, spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { pickerEntry } from "./native-app.ts"

// Opens each template's native app on an iOS simulator and fails on a red screen, a blank one (an
// empty accessibility tree, or nothing drawn) or a console error, saving the first screen in light and dark.
//
// It runs in an Expo development build made as the installation guide says, with the templates
// added and built once (`npx expo run:ios`). It swaps the app's index.js for one that holds every
// template, asks this script which one to open, and sends its console here; Metro bundles once,
// so switching costs a relaunch. index.js comes back when it's done.
//
//   bun scripts/native-smoke.ts --app ~/my-app --udid <simulator> [--templates email,work] [--out shots]
//   bun scripts/native-smoke.ts --app ~/my-app --udid <simulator> --open email   (stays open, printing the console)
//
// Needs Xcode's simctl and AXe (`axe`). Starts Metro on 8081 unless one is running, and stops it.

const { values } = parseArgs({
	options: {
		app: { type: "string" },
		udid: { type: "string" },
		templates: { type: "string" },
		out: { type: "string" },
		open: { type: "string" },
		port: { type: "string", default: "8099" },
	},
})
assert(values.app !== undefined && values.udid !== undefined, "Pass --app <Expo app> and --udid <simulator>.")
const app = resolve(values.app)
const udid = values.udid
const out = resolve(values.out ?? "native-smoke")
const port = Number(values.port)
const metro = "http://localhost:8081"

const templatesDir = join(app, "src/ui/uicontext/components/templates")
const installed = (await readdir(templatesDir)).filter((name) => existsSync(join(templatesDir, name, "native/main.ts"))).sort()
const wanted = values.open !== undefined ? [values.open] : (values.templates?.split(",") ?? installed)
for (const name of wanted) assert(installed.includes(name), `${name} has no native app in ${app}.`)

const config = JSON.parse(await readFile(join(app, "app.json"), "utf8")) as { expo: { name: string; slug: string; ios?: { bundleIdentifier?: string } } }
const bundleId = config.expo.ios?.bundleIdentifier
assert(bundleId !== undefined, "app.json has no ios.bundleIdentifier: build the app once with `npx expo run:ios`.")

const sh = (file: string, args: ReadonlyArray<string>) => execFileSync(file, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 << 20 })
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

// --- the app's side: which template to open, and its console --------------------------------------

let current = wanted[0]!
let logs: Array<{ level: string; text: string }> = []
const server = createServer((request, response) => {
	if (request.method === "GET") return response.end(current)
	let body = ""
	request.on("data", (chunk: Buffer) => (body += chunk.toString()))
	request.on("end", () => {
		try {
			const entry = JSON.parse(body) as { level: string; text: string }
			logs.push(entry)
			if (values.open !== undefined) console.log(`[${entry.level}] ${entry.text}`)
		} catch {
			// not one of ours
		}
		response.end()
	})
})
await new Promise<void>((done) => server.listen(port, done))

const forwarder = `// Written by the smoke check: sends the console and uncaught errors to it.
const send = (level, args) => {
	const text = args.map((a) => (a instanceof Error ? a.stack ?? String(a) : typeof a === "string" ? a : (() => { try { return JSON.stringify(a) } catch { return String(a) } })())).join(" ").slice(0, 4000)
	try { fetch("http://localhost:${port}/", { method: "POST", body: JSON.stringify({ level, text }) }).catch(() => {}) } catch {}
}
for (const level of ["log", "info", "warn", "error"]) {
	const original = console[level]
	console[level] = (...args) => { send(level, args); original?.apply(console, args) }
}
const handler = globalThis.ErrorUtils?.getGlobalHandler?.()
globalThis.ErrorUtils?.setGlobalHandler?.((error, fatal) => { send("error", [fatal ? "Fatal:" : "Uncaught:", error]); handler?.(error, fatal) })
`

const index = join(app, "index.js")
const kept = join(app, "index.js.before-smoke")
if (!existsSync(kept)) await copyFile(index, kept)
await writeFile(join(app, "smoke-console.js"), forwarder)
await writeFile(index, await pickerEntry(app, installed, `Effect.tryPromise(() => fetch("http://localhost:${port}/").then((r) => r.text())).pipe(Effect.orElseSucceed(() => ""))`, [
	`import "@effect/ui-native/networking"`,
	`import "./smoke-console.js"`,
]))

// --- Metro -----------------------------------------------------------------------------------------

const running = async () => {
	try {
		return (await (await fetch(`${metro}/status`)).text()).includes("running")
	} catch {
		return false
	}
}
const ownMetro = (await running()) ? undefined : spawn("npx", ["expo", "start", "--dev-client", "--port", "8081"], { cwd: app, stdio: "ignore", env: { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1" } })
for (let i = 0; !(await running()); i++) {
	assert(i < 120, "Metro didn't start.")
	await wait(1000)
}

// --- the simulator ---------------------------------------------------------------------------------

interface AxNode {
	readonly AXLabel?: string | null
	readonly AXValue?: string | null
	readonly type?: string
	readonly children?: ReadonlyArray<AxNode>
}
const tree = (): ReadonlyArray<AxNode> => {
	try {
		return JSON.parse(sh("axe", ["describe-ui", "--udid", udid])) as ReadonlyArray<AxNode>
	} catch {
		return []
	}
}
const words = (nodes: ReadonlyArray<AxNode>): Array<string> =>
	nodes.flatMap((node) => [...[node.AXLabel, node.AXValue].filter((s): s is string => typeof s === "string" && s.trim() !== ""), ...words(node.children ?? [])])

// what a screen shows when the bundle or the app failed, rather than the app
const failed = /Dismiss \(ESC\)|Reload \(⌘R\)|Unhandled JS Exception|SyntaxError|There was a problem|Error loading app|Could not connect to development server|No script URL provided/u

const launch = () => {
	spawnSync("xcrun", ["simctl", "terminate", udid, bundleId])
	sh("xcrun", ["simctl", "openurl", udid, `exp+${config.expo.slug}://expo-development-client/?url=${encodeURIComponent(metro)}&__expo_disable_fab=1&__expo_disable_onboarding=1`])
}

// the first screen has settled when the tree reads the same twice running
const settle = async (timeout: number) => {
	let last = ""
	for (const start = Date.now(); Date.now() - start < timeout; await wait(1500)) {
		// the app's own name labels the window
		const seen = words(tree()).filter((word) => word !== config.expo.name)
		// iOS asks before a link opens the app
		if (seen.some((word) => word.startsWith("Open in"))) {
			spawnSync("axe", ["tap", "--label", "Open", "--udid", udid])
			last = ""
			continue
		}
		const key = seen.join("|")
		if (failed.test(key)) return seen
		if (seen.length > 0 && key === last) return seen
		last = key
	}
	return words(tree()).filter((word) => word !== config.expo.name)
}

const look = (scheme: "light" | "dark") => sh("xcrun", ["simctl", "ui", udid, "appearance", scheme])
const shoot = (file: string) => sh("xcrun", ["simctl", "io", udid, "screenshot", "--type=png", file])

// The accessibility tree can be full while nothing is drawn yet (or ever), so the pixels decide too:
// a screen is blank when, between the status bar and the home indicator, all but a few pixels share
// one colour. simctl's BMP is uncompressed 32-bit, so it reads without a decoder.
const blank = async () => {
	const file = join(out, ".frame.bmp")
	sh("xcrun", ["simctl", "io", udid, "screenshot", "--type=bmp", file])
	const bmp = await readFile(file)
	const start = bmp.readUInt32LE(10)
	const width = bmp.readInt32LE(18)
	const height = Math.abs(bmp.readInt32LE(22))
	const counts = new Map<number, number>()
	let total = 0
	for (let y = Math.round(height * 0.08); y < height * 0.95; y += 2)
		for (let x = 0; x < width; x += 2) {
			const pixel = bmp.readUInt32LE(start + (y * width + x) * 4) & 0xffffff
			counts.set(pixel, (counts.get(pixel) ?? 0) + 1)
			total++
		}
	return Math.max(...counts.values()) > total * 0.9998
}
// the first frame can lag the tree: give it a few seconds to draw
const drawn = async () => {
	for (let i = 0; i < 8; i++) {
		if (!(await blank())) return true
		await wait(1000)
	}
	return false
}

sh("xcrun", ["simctl", "status_bar", udid, "override", "--time", "9:41", "--dataNetwork", "wifi", "--wifiBars", "3", "--cellularBars", "4", "--batteryState", "charged", "--batteryLevel", "100"])
// the development menu's first-run card would cover the app
spawnSync("xcrun", ["simctl", "spawn", udid, "defaults", "write", bundleId, "EXDevMenuIsOnboardingFinished", "-bool", "YES"])

const restore = async () => {
	server.close()
	ownMetro?.kill()
	await rename(kept, index)
}

if (values.open !== undefined) {
	look("light")
	launch()
	console.log(`Opened ${current}. Its console follows; Ctrl-C ends it and puts index.js back.`)
	process.on("SIGINT", () => void restore().then(() => process.exit(0)))
	await new Promise(() => {})
}

await mkdir(out, { recursive: true })
const results: Array<{ template: string; ok: boolean; problems: Array<string> }> = []
for (const [i, template] of wanted.entries()) {
	current = template
	logs = []
	look("light")
	launch()
	// the first launch waits for Metro's bundle
	const seen = await settle(i === 0 ? 180_000 : 45_000)
	const problems: Array<string> = []
	const red = seen.find((word) => failed.test(word))
	const front = tree()[0]?.AXLabel
	if (front !== config.expo.name) problems.push(`the app isn't on screen (${front ?? "nothing"} is): it quit`)
	else if (red !== undefined) problems.push(`red screen: ${seen.slice(0, 6).join(" / ")}`)
	else if (seen.length === 0) problems.push("blank screen: the accessibility tree is empty")
	else if (!(await drawn())) problems.push("blank screen: nothing drawn under the status bar")
	// the development client's loading banner can still cover a screen whose tree has settled, and
	// is gone by the time the scheme has changed: shoot both after a change
	look("dark")
	await wait(1500)
	if (problems.length === 0 && !(await drawn())) problems.push("blank screen in dark: nothing drawn under the status bar")
	shoot(join(out, `${template}-dark.png`))
	look("light")
	await wait(1500)
	shoot(join(out, `${template}-light.png`))
	// Effect's logger writes its errors through console.log
	for (const entry of logs) if (entry.level === "error" || /^\[[^\]]*\] (ERROR|FATAL) /u.test(entry.text)) problems.push(`console error: ${entry.text.split("\n").slice(0, 3).join(" ")}`)
	results.push({ template, ok: problems.length === 0, problems })
	console.log(`${problems.length === 0 ? "ok  " : "FAIL"} ${template}${problems.map((p) => `\n     ${p}`).join("")}`)
}
look("light")
await rm(join(out, ".frame.bmp"), { force: true })
await writeFile(join(out, "results.json"), JSON.stringify(results, null, 2))
await restore()
const failures = results.filter((r) => !r.ok).length
console.log(`${results.length - failures} of ${results.length} templates open clean. Screens in ${out}`)
process.exit(failures === 0 ? 0 : 1)
