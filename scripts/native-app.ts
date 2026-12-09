import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

// A new Expo app as the installation guide makes it, with the native setup and every template's
// native app installed from this branch's registry. The nightly bundle check and the device
// captures both start from it.

const root = fileURLToPath(new URL("..", import.meta.url))

export const run = (cwd: string, executable: string, args: ReadonlyArray<string>) => {
	console.log(`$ ${executable} ${args.join(" ")}`)
	const result = spawnSync(executable, args, { cwd, stdio: "inherit", env: { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1" } })
	assert(result.status === 0, `${executable} ${args.join(" ")} failed`)
}

/** Where a template's native app lands in the app. */
export const entryOf = (template: string) => `src/ui/uicontext/components/templates/${template}/native/main.ts`

/**
 * An entry for one app holding several templates: beside each template's entry it writes a copy that
 * exports the app instead of registering it, and returns index.js's source, which registers the one
 * `pick` names. `pick` is JavaScript for an Effect of a template's name; `first` lines run before
 * any template loads.
 */
export const pickerEntry = async (app: string, templates: ReadonlyArray<string>, pick: string, first: ReadonlyArray<string> = []) => {
	for (const name of templates) {
		const source = await readFile(join(app, entryOf(name)), "utf8")
		assert.equal(source.split("NativeApp.register(").length, 2, `${name}'s entry registers one app`)
		await writeFile(join(app, entryOf(name).replace(/main\.ts$/u, "picked.ts")), source.replace("NativeApp.register(", "export const app = (").replace(/,(\s*\)\s*)$/u, "$1"))
	}
	return [
		`import "./src/ui/uicontext/components/native/polyfills.ts"`,
		...first,
		`import * as NativeApp from "@effect/ui-native/NativeApp"`,
		`import { Effect, Layer } from "effect"`,
		...templates.map((name, i) => `import { app as app${i} } from "./${entryOf(name).replace(/main\.ts$/u, "picked.ts")}"`),
		`const apps = { ${templates.map((name, i) => `${JSON.stringify(name)}: app${i}`).join(", ")} }`,
		`NativeApp.register(Layer.unwrap((${pick}).pipe(Effect.map((name) => apps[name] ?? app0))))`,
		"",
	].join("\n")
}

/** Makes the app in `dir`/app and returns its path and the templates with a native app. */
export const makeNativeApp = async (dir: string) => {
	run(root, process.execPath, ["run", "registry:build"])
	const built = join(root, "www/public/r")
	// the built items name their dependencies on the site: point those at this build
	const registry = await realpath(await mkdtemp(join(tmpdir(), "uicontext-native-registry-")))
	try {
		for (const file of await readdir(built)) {
			if (!file.endsWith(".json")) continue
			const item = JSON.parse(await readFile(join(built, file), "utf8")) as { registryDependencies?: Array<string> }
			item.registryDependencies &&= item.registryDependencies.map((address) => join(registry, address.slice(address.lastIndexOf("/") + 1)))
			await writeFile(join(registry, file), JSON.stringify(item))
		}
		const items = new Set(await readdir(registry))
		const templates = (await readdir(join(root, "src/templates"), { withFileTypes: true }))
			.filter((entry) => entry.isDirectory() && items.has(`${entry.name}-native.json`))
			.map((entry) => entry.name)
		assert(templates.length > 0, "No template has a native app.")
		const shadcn = join(root, "node_modules/.bin/shadcn")
		run(dir, "npx", ["--yes", "create-expo-app@latest", "app", "--template", "blank-typescript", "--yes"])
		const app = join(dir, "app")
		// the guide's next line: follow the system's light or dark appearance
		const config = await readFile(join(app, "app.json"), "utf8")
		assert(config.includes(`"userInterfaceStyle": "light"`), "Expo's template no longer sets userInterfaceStyle: update the guide.")
		// and the guide's last step: the native setup's plugin turns pointer events on, for pinch
		const expo = JSON.parse(config.replace(`"userInterfaceStyle": "light"`, `"userInterfaceStyle": "automatic"`)) as { expo: { plugins?: Array<unknown> } }
		expo.expo.plugins = [...(expo.expo.plugins ?? []), "./plugins/pointer-events.cjs"]
		await writeFile(join(app, "app.json"), `${JSON.stringify(expo, null, 2)}\n`)
		run(app, shadcn, ["add", "--yes", join(registry, "native-setup.json")])
		run(app, "npm", ["pkg", "set", "main=index.js"])
		await rm(join(app, "App.tsx"))
		await rm(join(app, "index.ts"))
		run(app, shadcn, ["add", "--yes", ...templates.map((name) => join(registry, `${name}-native.json`))])
		// the CLI installs with npm: move native modules to the builds the Expo SDK supports
		run(app, "npx", ["expo", "install", "--fix"])
		return { app, templates }
	} finally {
		await rm(registry, { recursive: true, force: true })
	}
}
