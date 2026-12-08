import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

// Whether the native apps still bundle: a new Expo app as the installation guide makes it, the native
// setup and every template's native app installed from this branch's registry, then a release
// bundle for iOS and for Android. One entry imports them all, so one bundle covers each platform.
// No device: it catches a broken import or a package Metro can't take, not how a screen looks.

const root = fileURLToPath(new URL("..", import.meta.url))
const shadcn = join(root, "node_modules/.bin/shadcn")

const run = (cwd: string, executable: string, args: ReadonlyArray<string>) => {
	console.log(`$ ${executable} ${args.join(" ")}`)
	const result = spawnSync(executable, args, { cwd, stdio: "inherit", env: { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1" } })
	assert(result.status === 0, `${executable} ${args.join(" ")} failed`)
}

run(root, process.execPath, ["run", "registry:build"])
const built = join(root, "www/public/r")
// the built items name their dependencies on the site: point those at this build
const registry = await realpath(await mkdtemp(join(tmpdir(), "uicontext-native-registry-")))
for (const file of await readdir(built)) {
	if (!file.endsWith(".json")) continue
	const item = JSON.parse(await readFile(join(built, file), "utf8")) as { registryDependencies?: Array<string> }
	item.registryDependencies &&= item.registryDependencies.map((address) => join(registry, address.slice(address.lastIndexOf("/") + 1)))
	await writeFile(join(registry, file), JSON.stringify(item))
}
const items = new Set(await readdir(registry))
const natives = (await readdir(join(root, "src/templates"), { withFileTypes: true }))
	.filter((entry) => entry.isDirectory() && items.has(`${entry.name}-native.json`))
	.map((entry) => entry.name)
assert(natives.length > 0, "No template has a native app.")

const work = await realpath(await mkdtemp(join(tmpdir(), "uicontext-native-")))
try {
	run(work, "npx", ["--yes", "create-expo-app@latest", "app", "--template", "blank-typescript", "--yes"])
	const app = join(work, "app")
	run(app, shadcn, ["add", "--yes", join(registry, "native-setup.json")])
	run(app, "npm", ["pkg", "set", "main=index.js"])
	await rm(join(app, "App.tsx"))
	await rm(join(app, "index.ts"))
	run(app, shadcn, ["add", "--yes", ...natives.map((name) => join(registry, `${name}-native.json`))])
	const setup = await readFile(join(app, "index.js"), "utf8")
	await writeFile(join(app, "index.js"), [
		setup,
		...natives.map((name) => `import "./src/ui/uicontext/components/templates/${name}/native/main.ts"`),
		"",
	].join("\n"))
	for (const platform of ["ios", "android"]) {
		run(app, "npx", ["expo", "export", "--platform", platform, "--output-dir", `dist-${platform}`])
	}
	console.log(`Bundled the starter and ${natives.length} templates (${natives.join(", ")}) for iOS and Android`)
} finally {
	await rm(work, { recursive: true, force: true })
	await rm(registry, { recursive: true, force: true })
}
