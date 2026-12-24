import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { cp, lstat, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { parseArgs } from "node:util"
import { fileURLToPath, pathToFileURL } from "node:url"
import { chromium, type Browser, type Page } from "playwright"
import { preview } from "vite"
import { catalog } from "./catalog.ts"
import { shard } from "./check-pages.ts"
import { starters } from "./starters.ts"
import { unusedIn } from "./unused.ts"

const root = fileURLToPath(new URL("..", import.meta.url))
const fixtures = join(root, "verification/registry-consumer")
const { values } = parseArgs({ options: {
	case: { type: "string" },
	template: { type: "string" },
	items: { type: "string" },
	report: { type: "string" },
	keep: { type: "boolean" },
	"negative-control": { type: "boolean" },
	/** every app template and two pieces of each catalog group, into a fresh app as the installation guide makes it */
	fresh: { type: "boolean" },
} })
assert(Boolean(values.template) === Boolean(values.items), "Use --template and --items together.")
assert(!(values.case && values.template), "Choose a built-in case or provide a template.")
assert(!((values.template || values.case) && values["negative-control"]), "The negative control uses the standard form fixture.")

type Case = {
	name: string
	items: ReadonlyArray<string>
	template?: string
	platform?: ReadonlyArray<string>
	/** the app's package inside a workspace, where components.json lives: "apps/web" */
	cwd?: string
	/** let items replace the template's files (app-setup's vite.config.ts and base.css) */
	overwrite?: boolean
	/** record the installed items in uicontext.lock.json and check that every file matches */
	lock?: boolean
	/** copy this docs page's examples into src/ as the docs show them, so they compile against the install */
	examples?: string
	/** a fresh app from the installation guide, showing a template or a piece's docs demo */
	fresh?: { readonly template: string } | { readonly demo: string }
	/** follow the Installation page's "Start a new app" steps as written, with npm */
	guide?: true
	/** bring the kit's own tests for the items into the app with scripts/uicontext-tests.ts, from this checkout, and run them */
	tests?: true
}
type RegistryItem = { dependencies?: string[]; devDependencies?: string[]; registryDependencies?: string[]; files: Array<{ path: string; target: string }> }
type Manifest = { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
type Journey = { name: string; passed: true }
type Smoke = {
	/** runs before the first navigation: fake the app's server with page.route */
	setup?: (options: { page: Page; baseURL: string }) => Promise<void>
	run: (options: { page: Page; baseURL: string }) => Promise<{ journeys: Journey[] }>
}

const form: Case = { name: "form-controls", items: ["input"] }
const webMcp = ["@w3c/webmcp-polyfill@0.2.0"]
const builtIn: ReadonlyArray<Case> = [
	form,
	{ name: "picker", items: ["combobox"] },
	{ name: "editor", items: ["editor"] },
	{ name: "route-nav", items: ["route-tabs"] },
	{ name: "tabs", items: ["tabs"] },
	{ name: "conversation-viewport", items: ["conversation-viewport"] },
	{ name: "composer", items: ["composer"] },
	{ name: "menu-dialog", items: ["record-detail", "dialog"] },
	{ name: "primitives-overlays", items: ["switch", "checkbox", "menu", "toast", "sheet"] },
	{ name: "agent-table", items: ["agent-tools", "tool-confirmation", "data-grid"], platform: webMcp },
	{ name: "contracts", items: ["editor", "data-grid", "agent-tools", "tool-confirmation"], platform: webMcp },
	{
		name: "app-bootstrap",
		items: ["app-setup", "app-bootstrap", "app-shell", "sign-in-form"],
		cwd: "apps/web",
		overwrite: true,
		lock: true,
	},
	{ name: "issue-tracker-template", items: ["issue-tracker"], platform: webMcp },
	// one item, then its docs page's examples: the install brings what they import, through its dependencies
	{ name: "dialog-examples", items: ["dialog"], examples: "dialog" },
	{ name: "list-examples", items: ["record-list"], examples: "record-list" },
	// the kit's own tests in a fresh app: the script says what they need, then they run against the installed copy
	{ name: "shipped-tests", items: ["app-setup", "prose"], tests: true },
]
// A fresh app, as the installation guide makes one: the setup, then the item, with the plain add
// command and no components.json. A template runs from its main.ts, as its page says; a piece shows
// its docs demo through createApp. Each must compile, build and load with no errors.
const freshCases = (): ReadonlyArray<Case> => {
	const templates = Object.entries(starters).map(([slug, { dir }]): Case => ({ name: `fresh-${slug}`, items: ["app-setup", slug], fresh: { template: dir } }))
	const pieces = Object.values(catalog).flatMap((entries) =>
		Object.keys(entries).filter((slug) => !["app-setup", "app-bootstrap"].includes(slug) && existsSync(join(examplesDir, slug, "demo.ts"))).slice(0, 2))
	return [...templates, ...pieces.map((slug): Case => {
		const uses = /uses: "([^"]+)"/u.exec(readFileSync(join(examplesDir, slug, "demo.ts"), "utf8"))?.[1]?.split(" ") ?? []
		return { name: `fresh-${slug}`, items: ["app-setup", "app-bootstrap", slug, ...uses], fresh: { demo: slug } }
	}), { name: "installation-npm", items: [], guide: true }]
}
// App setup installs these at the app's root; everything else installs under src/ui/uicontext.
const appTargets = new Set(["~/vite.config.ts", "~/tsconfig.uicontext.json", "~/src/base.css", "~/scripts/uicontext-lock.ts", "~/scripts/uicontext-tests.ts"])
const examplesDir = join(root, "www/src/examples")
const cases: ReadonlyArray<Case> = values.fresh ? (values.case === undefined ? shard(freshCases()) : freshCases().filter(({ name }) => name === values.case))
	: values.template && values.items
	? [{ name: "custom", template: resolve(values.template), items: values.items.split(",") }]
	: values.case === undefined ? builtIn : builtIn.filter(({ name }) => name === values.case)
assert(cases.length > 0, `Unknown consumer case "${values.case}". Choose ${builtIn.map(({ name }) => name).join(", ")}.`)

const { NODE_PATH: _, ...env } = process.env
const bun = process.execPath
const artifactPath = (item: string) => {
	assert(/^[a-z][a-z\d-]*$/u.test(item), `Invalid registry item ${item}`)
	return join(localRegistry, `${item}.json`)
}
/** An example's text as the docs show it: imports point where the registry installs the source. */
const asShown = (source: string) => source
	.replaceAll('"../../../../src/', '"./ui/uicontext/components/')
	.replaceAll('"../../../../registry/app-setup/base.css"', '"./base.css"')
	.replaceAll('"../../../../registry/', '"./ui/uicontext/')
	.replaceAll('"../_shared/', '"./')

/** Copies a docs page's examples, and the sample data they import, into the app's src/. */
async function copyExamples(slug: string, src: string) {
	const folder = join(examplesDir, slug)
	const pending = (await readdir(folder)).filter((file) => file.endsWith(".ts") && !file.endsWith(".still.ts")).map((file) => join(folder, file))
	const copied = new Set<string>()
	for (const file of pending) {
		if (copied.has(file)) continue
		const source = await readFile(file, "utf8")
		// an example that names other items in `uses` needs more than this install
		if (/^\s*uses: "/mu.test(source) || /, uses: "/u.test(source)) continue
		copied.add(file)
		const target = join(src, basename(file))
		assert(!existsSync(target), `Two example files would land at ${target}`)
		await writeFile(target, asShown(source))
		for (const [, specifier] of source.matchAll(/from "(\.\.?\/[^"]+\.ts)"/gu)) {
			const imported = resolve(dirname(file), specifier!)
			if (inside(examplesDir, imported)) pending.push(imported)
		}
	}
	assert(copied.size > 0, `No examples for ${slug}`)
	return [...copied].map((file) => relative(examplesDir, file))
}

/**
 * `update` on a tiny kit repository: one file replaced (you hadn't edited it), one merged (you had,
 * on other lines), one left with markers (both sides changed the same line), and one you copied by
 * hand and adopted, which merges against the commit you gave and then belongs to its item.
 */
function lockUpdateExercise(bun: string, lockScript: string) {
	// scratch directories, so the exercise's files never reach the install's typecheck and build
	const app = mkdtempSync(join(tmpdir(), "uicontext-app-"))
	const kit = mkdtempSync(join(tmpdir(), "uicontext-kit-"))
	try {
		lockUpdateSteps(app, kit, bun, lockScript)
	} finally {
		rmSync(app, { recursive: true, force: true })
		rmSync(kit, { recursive: true, force: true })
	}
}

/** The steps of the update exercise: an empty app, and a kit repository with two commits. */
function lockUpdateSteps(app: string, kit: string, bun: string, lockScript: string) {
	const write = (path: string, text: string) => writeFileSync(join(kit, path), text)
	const kitFile = (name: string) => join(app, "src/ui/uicontext/components", name)
	const git = (message: string) => run(kit, "git", ["-c", "user.email=kit@example", "-c", "user.name=kit", "commit", "-qm", message])
	const gitAdd = () => run(kit, "git", ["add", "registry.json", "src"])
	run(kit, "git", ["init", "-q"])
	const source = (name: string) => `${name.charAt(0).toUpperCase()}${name.slice(1)}.ts`
	const item = (name: string) => `  { "name": "${name}", "files": [{ "path": "src/${source(name)}", "target": "~/src/ui/uicontext/components/${source(name)}" }] }`
	const registry = (names: ReadonlyArray<string>) => write("registry.json", `{ "items": [\n${names.map(item).join(",\n")}\n] }\n`)
	mkdirSync(join(app, "src/ui/uicontext/components"), { recursive: true })
	mkdirSync(join(kit, "src"))

	write("src/Plain.ts", "first line\nsecond line\nthird line\n")
	write("src/Both.ts", "one\ntwo\nthree\n")
	write("src/Clash.ts", "alpha\nbeta\ngamma\n")
	write("src/Added.ts", "top\nheld\nbottom\n")
	registry(["plain", "both", "clash", "added"])
	gitAdd()
	git("A")
	const a = command(kit, "git", ["rev-parse", "HEAD"]).output.trim()
	assert(/^[0-9a-f]{40}$/u.test(a), "the fixture's first commit")

	writeFileSync(kitFile("Plain.ts"), "first line\nsecond line\nthird line\n")
	writeFileSync(kitFile("Both.ts"), "one\ntwo\nthree\n")
	writeFileSync(kitFile("Clash.ts"), "alpha\nbeta\ngamma\n")
	run(app, bun, [lockScript, "record", a, "plain", "both", "clash", "--registry", join(kit, "registry.json")])
	writeFileSync(kitFile("Added.ts"), "top changed by you\nheld\nbottom\n")
	run(app, bun, [lockScript, "adopt", a, "src/ui/uicontext/components/Added.ts"])

	write("src/Plain.ts", "first line\nsecond line\nTHIRD LINE BY UPSTREAM\n")
	write("src/Both.ts", "one\ntwo changed by you\ntwo changed by upstream, same line\nthree\n")
	write("src/Clash.ts", "alpha changed\nbeta\ngamma\n")
	write("src/Added.ts", "top\nheld\nbottom\nnow upstream too\n")
	registry(["plain", "both", "clash", "added"])
	gitAdd()
	git("B")
	const b = command(kit, "git", ["rev-parse", "HEAD"]).output.trim()

	// your edits: Both on the line upstream also changed, Clash on a line upstream left alone
	writeFileSync(kitFile("Plain.ts"), "first line\nsecond line\nthird line\n")
	writeFileSync(kitFile("Both.ts"), "one\ntwo changed by you\nthree\n")
	writeFileSync(kitFile("Clash.ts"), "alpha\nbeta\ngamma changed by you\n")
	const updated = command(app, bun, [lockScript, "update", b, "plain", "both", "clash", "added", "--source", kit])
	assert(updated.status === 1, `update should report its conflict and stop:\n${updated.output}`)
	assert(updated.output.includes("conflict    src/ui/uicontext/components/Both.ts"), updated.output)
	assert(updated.output.includes("updated     src/ui/uicontext/components/Plain.ts"), updated.output)
	assert(updated.output.includes("merged      src/ui/uicontext/components/Clash.ts"), updated.output)
	assert(readFileSync(kitFile("Plain.ts"), "utf8").includes("THIRD LINE BY UPSTREAM"), "the untouched file is replaced")
	assert(readFileSync(kitFile("Clash.ts"), "utf8") === "alpha changed\nbeta\ngamma changed by you\n", "both edits survive a clean merge")
	assert(readFileSync(kitFile("Both.ts"), "utf8").includes("<<<<<<<"), "the clash carries markers")

	writeFileSync(kitFile("Both.ts"), "one\ntwo changed by you\ntwo changed by upstream, same line\nthree\n")
	const record = command(app, bun, [lockScript, "record", b, "plain", "both", "clash", "added", "--source", kit])
	assert(record.status === 0, `record after the fix:\n${record.output}`)
	assert(readFileSync(kitFile("Added.ts"), "utf8") === "top changed by you\nheld\nbottom\nnow upstream too\n", "the adopted file merges against its own commit")
	const lock = JSON.parse(readFileSync(join(app, "uicontext.lock.json"), "utf8")) as { items: Record<string, unknown>; adopted?: Record<string, unknown> }
	assert(Object.keys(lock.items).length === 4, `items recorded: ${Object.keys(lock.items).join(", ")}`)
	assert(lock.adopted === undefined || Object.keys(lock.adopted).length === 0, "an item's file is the item's now, not an adopted one")
	assert(command(app, bun, [lockScript, "status"]).output.includes("Every installed file is as it was installed."), "status after the update")
}

/**
 * The kit's own tests in a fresh app: `scripts/uicontext-tests.ts` brings them in from a commit of
 * this checkout, and Vitest runs them against the installed copy. The commit is made in a scratch
 * repository from the working tree's registry.json and tests, since those are what the app installed
 * from. Prose alone has no test that runs: both of its tests import the citations piece, and the
 * script says so.
 */
async function shippedTests(pkg: string, items: ReadonlyArray<string>, setupSteps: string[]) {
	const kit = mkdtempSync(join(tmpdir(), "uicontext-kit-"))
	try {
		mkdirSync(join(kit, "test"))
		mkdirSync(join(kit, "registry", "app-setup"), { recursive: true })
		cpSync(join(root, "registry.json"), join(kit, "registry.json"))
		// what the tests script reads beside the tests: the Vitest config it writes, and the package.json it names versions from
		cpSync(join(root, "package.json"), join(kit, "package.json"))
		cpSync(join(root, "registry/app-setup/vitest.config.ts"), join(kit, "registry", "app-setup", "vitest.config.ts"))
		for (const file of ["kit-harness.ts", ...readdirSync(join(root, "test")).filter((name) => name.endsWith(".test.ts"))]) {
			cpSync(join(root, "test", file), join(kit, "test", file))
		}
		const git = (message: string) => run(kit, "git", ["-c", "user.email=kit@example", "-c", "user.name=kit", "commit", "-qm", message])
		run(kit, "git", ["init", "-q"])
		run(kit, "git", ["add", "registry.json", "test", "package.json", "registry"])
		git("the kit's registry and tests")
		const commit = command(kit, "git", ["rev-parse", "HEAD"]).output.trim()
		assert(/^[0-9a-f]{40}$/u.test(commit), "the kit's commit")

		// with Bun, as the lock exercise runs the lock script: the runner's Node isn't pinned to one that reads TypeScript
		const lockScript = join(pkg, "scripts/uicontext-lock.ts")
		const testsScript = join(pkg, "scripts/uicontext-tests.ts")
		const shipped = () => command(pkg, bun, [testsScript, "add", "prose", "--source", kit])
		run(pkg, bun, [lockScript, "record", commit, ...items, "--registry", join(root, "registry.json")])
		// with the setup and prose alone, the script writes nothing and says what the tests need
		const first = shipped()
		assert(first.status === 0, `add before citations:\n${first.output}`)
		assert(/\bskipped\s+test\/prose\.test\.ts\s+\(needs/u.test(first.output), first.output)
		assert(first.output.includes("src/Cite.ts, which this app hasn't installed: the citations item brings it"), first.output)
		assert(!existsSync(join(pkg, "test")), `add before citations wrote a test:\n${first.output}`)
		setupSteps.push("the tests script names the item a skipped test needs")

		await install(pkg, artifactPath("citations"))
		// the setup brings no test runner: the script says what to install, at the versions the kit develops with
		const second = shipped()
		assert(second.status === 0, `add after citations:\n${second.output}`)
		const installLine = /^  npm install -D (.+)$/mu.exec(second.output)?.[1]
		assert(installLine === "vitest@5.1.1", `add after citations:\n${second.output}`)
		const major = Number(/^(\d+)/u.exec(command(pkg, "npm", ["--version"]).output.trim())?.[1])
		const packages = ["--no-audit", "--no-fund", "-D", ...String(installLine).split(" ")]
		// a runner's npm may be 10, which can't install Vitest 5 (the script says to update it): here npm 11 runs through npx
		if (major <= 10) run(pkg, "npx", ["-y", "npm@11", "install", ...packages])
		else run(pkg, "npm", ["install", ...packages])
		setupSteps.push("the tests script names the packages its tests need, at the kit's versions")

		const third = shipped()
		assert(third.status === 0, `add with the runner installed:\n${third.output}`)
		assert(third.output.includes("copied     test/uicontext/prose.test.ts"), third.output)
		assert(third.output.includes("copied     vitest.config.ts"), third.output)
		const tests = readdirSync(join(pkg, "test/uicontext"))
		assert(tests.includes("kit-harness.ts") && tests.includes("prose.test.ts"), tests.join(", "))
		assert(readFileSync(join(pkg, "test/uicontext/prose.test.ts"), "utf8").includes('from "../../src/ui/uicontext/components/Prose.ts"'), "the test imports the installed Prose.ts")
		assert(readFileSync(join(pkg, "vitest.config.ts"), "utf8") === readFileSync(join(root, "registry/app-setup/vitest.config.ts"), "utf8"), "the app's vitest.config.ts is the kit's")
		setupSteps.push("the kit's tests of prose brought in from the checkout's commit, with the config they run in")

		// as CI has it: the locale the kit's tests are written for. The app's own binary, not npx: what
		// is checked is vitest's exit, not npm's
		const ran = command(pkg, join(pkg, "node_modules", ".bin", "vitest"), ["run", "test/uicontext"], { LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" })
		assert(ran.status === 0, `vitest in the app exited ${ran.status}:\n${ran.output}`)
		assert(/Test Files\s+\d+ passed \(\d+\)/u.test(ran.output), ran.output)
		setupSteps.push("the shipped tests pass in the app")
	} finally {
		rmSync(kit, { recursive: true, force: true })
	}
}

const json = async <A>(path: string): Promise<A> => JSON.parse(await readFile(path, "utf8")) as A
const command = (cwd: string, executable: string, args: ReadonlyArray<string>, environment: NodeJS.ProcessEnv = {}) => {
	const result = spawnSync(executable, args, {
		cwd, env: { ...env, ...environment }, encoding: "utf8", timeout: 120_000, stdio: ["ignore", "pipe", "pipe"],
	})
	if (result.error) throw result.error
	// a tool that colours its output on CI (vitest does) is read here as it reads without a terminal
	return { status: result.status, output: (result.stdout + result.stderr).replace(/\u001b\[[0-9;]*[A-Za-z]/gu, "") }
}
const run = (cwd: string, executable: string, args: ReadonlyArray<string>) => {
	const result = command(cwd, executable, args)
	assert(result.status === 0, `${basename(executable)} ${args.join(" ")} failed\n${result.output}`)
}
const inside = (dir: string, path: string) => {
	const child = relative(dir, path)
	return child !== ".." && !child.startsWith(`..${sep}`) && !isAbsolute(child)
}

async function verifyLinks(dir: string, path = dir) {
	for (const entry of await readdir(path, { withFileTypes: true })) {
		const file = join(path, entry.name)
		if (entry.isSymbolicLink()) assert(inside(dir, await realpath(file)), `${file} resolves outside the consumer`)
		if (entry.isDirectory()) await verifyLinks(dir, file)
	}
}

async function copyTemplate(source: string, target: string) {
	await cp(source, target, {
		recursive: true,
		filter: async (path) => {
			if ([".git", "node_modules", "dist"].includes(basename(path))) return false
			assert(!(await lstat(path)).isSymbolicLink(), `Template files must be local (${path})`)
			return true
		},
	})
}

async function install(app: string, path: string, overwrite = false) {
	const item = await json<RegistryItem>(path)
	run(app, join(root, "node_modules/.bin/shadcn"), ["add", "--yes", ...(overwrite ? ["--overwrite"] : []), "--cwd", app, path])
	await checkPins(app, item)
}

/** The item's packages are saved at its exact versions, and its files land where they belong. */
async function checkPins(app: string, item: RegistryItem) {
	const manifest = await json<Manifest>(join(app, "package.json"))
	for (const group of ["dependencies", "devDependencies"] as const) {
		for (const dependency of item[group] ?? []) {
			const at = dependency.indexOf("@", 1)
			assert(at > 0, `Unpinned registry dependency ${dependency}`)
			const name = dependency.slice(0, at)
			assert.equal(manifest[group]?.[name], dependency.slice(at + 1), `installed dependency ${name}`)
		}
	}
	for (const file of item.files) {
		assert(file.target.startsWith("~/src/ui/uicontext/") || appTargets.has(file.target), `Unexpected target ${file.target}`)
		assert(inside(app, await realpath(join(app, file.target.slice(2)))), `Installed outside consumer ${file.target}`)
	}
}

async function runBrowser(app: string, browser: Browser, blockStyles: boolean) {
	const server = await preview({ configFile: false, root: app, preview: { host: "127.0.0.1", port: 0 } })
	try {
		const address = server.httpServer.address()
		assert(address && typeof address !== "string", "Consumer preview did not bind a port.")
		const baseURL = `http://127.0.0.1:${address.port}`
		const page = await browser.newPage({ colorScheme: "light" })
		try {
			page.setDefaultTimeout(10_000)
			const errors: string[] = []
			page.on("pageerror", (error) => errors.push(error.message))
			page.on("console", (message) => {
				if (message.type() === "error") errors.push(message.text())
			})
			let intercepted = 0
			if (blockStyles) await page.route("**/*.css", (route) => {
				intercepted++
				return route.fulfill({ contentType: "text/css", body: "" })
			})
			const smoke = await import(pathToFileURL(join(app, "smoke.mjs")).href) as Smoke
			await smoke.setup?.({ page, baseURL })
			await page.goto(baseURL)
			if (blockStyles) {
				await assert.rejects(smoke.run({ page, baseURL }), /compiled FormControls styles/u)
				assert(intercepted > 0, "The negative control did not intercept a built stylesheet.")
				assert.deepEqual(errors, [])
				return { journeys: [{ name: "missing built stylesheet fails the authored-value assertion", passed: true }] }
			}
			const result = await smoke.run({ page, baseURL })
			assert.deepEqual(errors, [], "Browser errors")
			assert(result.journeys.length > 0 && result.journeys.every((j) => j.name && j.passed === true))
			return result
		} finally {
			await page.close()
		}
	} finally {
		await server.close()
	}
}

/** The entry a fresh app runs, and a smoke check that it shows something and logs no errors. */
async function writeFresh(app: string, fresh: NonNullable<Case["fresh"]>) {
	const setup = ['import "./ui/uicontext/app-setup/webmcp.ts"', 'import "./base.css"']
	if ("template" in fresh) {
		await writeFile(join(app, "src/entry.ts"), [...setup, `import "./ui/uicontext/components/templates/${fresh.template}/main.ts"`, ""].join("\n"))
	} else {
		// the demo as its docs page shows it, and the sample data it imports
		const pending = [join(examplesDir, fresh.demo, "demo.ts")]
		for (const file of pending) {
			const source = await readFile(file, "utf8")
			await writeFile(join(app, "src", basename(file)), asShown(source))
			for (const [, specifier] of source.matchAll(/from "(\.\.?\/[^"]+\.ts)"/gu)) {
				const imported = resolve(dirname(file), specifier!)
				if (inside(examplesDir, imported) && !pending.includes(imported)) pending.push(imported)
			}
		}
		await writeFile(join(app, "src/entry.ts"), [
			...setup,
			'import { Component, Route } from "effect/ui"',
			'import { createApp } from "./ui/uicontext/components/app/createApp.ts"',
			'import * as demo from "./demo.ts"',
			"",
			'const AppRoute = Route.union({ Home: Route.make("/"), NotFound: Route.make("/*") })',
			'const exported = Object.entries(demo).filter(([name]) => name !== "example")',
			"// the demo's component, or the function that draws it",
			"const render = (exported.find(([, value]) => Component.isComponent(value)) ?? exported.find(([name, value]) => typeof value === \"function\" && /^[A-Z]/u.test(name)))?.[1] as unknown as (h: unknown, options: { readonly key: string }) => never",
			'createApp({ routes: AppRoute, page: (h) => render(h, { key: "demo" }) }).run()',
			"",
		].join("\n"))
	}
	await writeFile(join(app, "smoke.mjs"), `export async function run({ page }) {
	await page.waitForFunction(() => (document.querySelector("#app")?.textContent ?? "").trim().length > 0)
	// let it settle: late errors from queries and mounts count too
	await page.waitForTimeout(1000)
	return { journeys: [{ name: "fresh app shows ${"template" in fresh ? `the ${fresh.template} template` : `the ${fresh.demo} demo`}", passed: true }] }
}
`)
}

type GuideBlock = { readonly words?: string; readonly command?: string; readonly code?: string; readonly label?: string }

/**
 * The Installation page's "Start a new app", step by step, with npm: its commands run (the registry
 * addresses point at this build), its files are written, and its overrides merge into package.json.
 * The fixture stands in for `npm create vite`, and already holds the page's index.html.
 */
async function followInstallation(app: string) {
	const { installation } = await import("../www/src/guides.ts")
	const steps = installation.sections.find(({ id }) => id === "new-app")?.blocks.flatMap((block) => "steps" in block ? block.steps : [])
	assert(steps && steps.length > 0, "The Installation page has no new-app steps.")
	const manifest = await json<Manifest & { packageManager?: string; overrides?: unknown }>(join(app, "package.json"))
	delete manifest.packageManager
	delete manifest.overrides
	await writeFile(join(app, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`)
	const items: string[] = []
	for (const block of steps.flatMap(({ blocks }) => blocks as ReadonlyArray<GuideBlock>)) {
		if (block.command !== undefined) {
			const [tool, ...args] = block.command.split(" ")
			if (block.command.startsWith("npm create") || tool === "cd" || block.command === "npm run dev") continue
			if (tool === "npm") run(app, "npm", args)
			else {
				assert(tool === "npx" && args[0] === "shadcn@latest" && args[1] === "add", `Unknown command ${block.command}`)
				const names = args.slice(2).map((address) => /^https:\/\/uicontext\.com\/r\/([a-z][a-z\d-]*)\.json$/u.exec(address)?.[1])
				assert(names.every((name) => name !== undefined), `Unknown address in ${block.command}`)
				run(app, join(root, "node_modules/.bin/shadcn"), ["add", "--yes", "--cwd", app, ...names.map(artifactPath)])
				items.push(...names)
			}
		} else if (block.code !== undefined && block.label !== undefined) {
			if (block.label === "the overrides") {
				const current = await json<Record<string, unknown>>(join(app, "package.json"))
				await writeFile(join(app, "package.json"), `${JSON.stringify({ ...current, ...JSON.parse(block.code) }, null, 2)}\n`)
			} else if (block.label === "index.html") {
				const page = await readFile(join(app, "index.html"), "utf8")
				for (const line of block.code.split("\n").map((text) => text.trim()).filter((text) => text !== "" && !text.startsWith("<!--"))) {
					assert(page.includes(line), `The fresh app's index.html lacks the page's line ${line}`)
				}
			} else if (/^[\w./-]+$/u.test(block.label)) await writeFile(join(app, block.label), `${block.code}\n`)
		}
	}
	assert(existsSync(join(app, "package-lock.json")) && !existsSync(join(app, "bun.lock")), "npm did not install the app.")
	for (const name of items) await checkPins(app, await json<RegistryItem>(artifactPath(name)))
	await writeFile(join(app, "smoke.mjs"), `export async function run({ page }) {
	await page.getByRole("heading", { name: "Hello" }).waitFor()
	await page.waitForTimeout(1000)
	return { journeys: [{ name: "the Installation page's app shows Hello", passed: true }] }
}
`)
	return items
}

async function verifyConsumer(test: Case, browser: Browser, mode: "regular" | "broken-closure" | "blocked-css") {
	const app = await realpath(await mkdtemp(join(tmpdir(), "uicontext-consumer-")))
	try {
		if (test.template) await copyTemplate(test.template, app)
		else if (test.fresh || test.guide || test.tests !== undefined) await copyTemplate(join(fixtures, "fresh"), app)
		else {
			await copyTemplate(join(fixtures, "common"), app)
			await copyTemplate(join(fixtures, "cases", test.name), app)
		}
		const manifest = await json<Manifest>(join(app, "package.json"))
		for (const name of ["effect", "@stylexjs/stylex"]) {
			assert(!manifest.dependencies?.[name] && !manifest.devDependencies?.[name], `Template preinstalls ${name}`)
		}
		// the app's package: the fixture itself, or one package of a workspace
		const pkg = join(app, test.cwd ?? "")
		if (test.guide) {
			const items = await followInstallation(app)
			await verifyLinks(app)
			run(app, join(app, "node_modules/.bin/tsc"), ["--noEmit"])
			run(app, join(app, "node_modules/.bin/vite"), ["build"])
			return { ...await runBrowser(app, browser, false), items, setupSteps: ["Installation page with npm", "strict typecheck", "production build"] }
		}
		run(app, bun, ["install"])
		if (test.platform) run(pkg, bun, ["add", "--dev", ...test.platform])
		for (const name of test.items) {
			let path = artifactPath(name)
			if (mode === "broken-closure") {
				const item = await json<RegistryItem>(path)
				item.files = item.files.filter((file) => file.path !== "src/Sx.ts")
				path = join(app, "broken-form-controls.json")
				await writeFile(path, JSON.stringify(item))
			}
			await install(pkg, path, test.overwrite)
		}
		const examples = test.examples === undefined ? [] : await copyExamples(test.examples, join(pkg, "src"))
		if (test.fresh) await writeFresh(pkg, test.fresh)
		await verifyLinks(app)
		// what the install carries that nothing in it uses (its files and the examples copied above): reported, not failed
		const carried = unusedIn(join(pkg, "src"))
		// a workspace package may have its own bins (isolated installs) or share the root's
		const bin = (name: string) => [pkg, app].map((dir) => join(dir, "node_modules/.bin", name)).find((path) => existsSync(path)) ?? join(app, "node_modules/.bin", name)
		const tsc = bin("tsc")
		const setupSteps = ["fresh app", "built registry local JSON install", "installed targets and dependency pins"]
		if (test.cwd) setupSteps.push("workspace package install")
		if (examples.length > 0) setupSteps.push(`docs examples: ${examples.join(", ")}`)
		if (test.lock) {
			const lockScript = join(pkg, "scripts/uicontext-lock.ts")
			run(pkg, bun, [lockScript, "record", "local", ...test.items, "--registry", join(root, "registry.json")])
			const lock = await json<{ items: Record<string, { ref: string; files: Record<string, string> }> }>(join(pkg, "uicontext.lock.json"))
			// the named items and the items they depend on
			assert(test.items.every((name) => Object.hasOwn(lock.items, name)), Object.keys(lock.items).join(", "))
			assert(Object.values(lock.items).every((item) => item.ref === "local" && Object.keys(item.files).length > 0))
			const status = command(pkg, bun, [lockScript, "status"])
			assert(status.status === 0 && /as it was installed/u.test(status.output), status.output)
			setupSteps.push("lock records every installed file")
			lockUpdateExercise(bun, lockScript)
			setupSteps.push("lock update merges a newer commit three ways")
		}
		if (test.tests !== undefined) {
			await shippedTests(pkg, test.items, setupSteps)
			return { items: test.items, setupSteps, journeys: [{ name: "the kit's tests pass against the installed copy", passed: true }] }
		}
		if (mode === "broken-closure") {
			const checked = command(app, tsc, ["--noEmit"])
			assert(checked.status !== 0 && /Cannot find module '\.\/Sx\.ts'/u.test(checked.output), checked.output)
			return { items: test.items, setupSteps, journeys: [{ name: "missing source closure fails typecheck", passed: true }] }
		}
		run(pkg, tsc, ["--noEmit"])
		const files = command(pkg, tsc, ["--listFilesOnly"])
		assert(files.status === 0, files.output)
		for (const path of files.output.trim().split("\n")) {
			assert(inside(app, await realpath(resolve(pkg, path))), `TypeScript resolved outside the consumer (${path})`)
		}
		run(pkg, bin("vite"), ["build"])
		// the DevTools are for `vite dev`: a build carries neither their script nor their panel
		for (const file of await readdir(join(pkg, "dist"), { recursive: true })) {
			if (/\.(html|js)$/u.test(file)) assert(!/@effect-ui\/|Paused at #/u.test(await readFile(join(pkg, "dist", file), "utf8")), `The build carries the DevTools (${file})`)
		}
		return {
			...await runBrowser(pkg, browser, mode === "blocked-css"),
			items: test.items,
			setupSteps: [...setupSteps, "strict typecheck", "production build"],
			carried: { files: carried.files, exports: carried.exports.map(({ file, names }) => `${file}: ${names.join(", ")}`) },
		}
	} finally {
		if (values.keep) console.log(`Kept consumer at ${app}`)
		else await rm(app, { recursive: true, force: true })
	}
}

run(root, bun, ["run", "registry:build"])
// The built items name their dependencies on the site. Point those at this build, so every case
// installs this branch's items.
const localRegistry = await realpath(await mkdtemp(join(tmpdir(), "uicontext-registry-")))
for (const file of await readdir(join(root, "www/public/r"))) {
	if (!file.endsWith(".json")) continue
	const item = await json<RegistryItem>(join(root, "www/public/r", file))
	item.registryDependencies &&= item.registryDependencies.map((address) => join(localRegistry, address.slice(address.lastIndexOf("/") + 1)))
	await writeFile(join(localRegistry, file), JSON.stringify(item))
}
const chrome = env["CHROME_PATH"]
const browser = await chromium.launch(chrome ? { executablePath: chrome } : {})
const results = []
try {
	if (values["negative-control"]) {
		for (const mode of ["broken-closure", "blocked-css"] as const) {
			results.push(await verifyConsumer(form, browser, mode))
			console.log(`Detected ${mode}`)
		}
	} else {
		for (const test of cases) {
			results.push(await verifyConsumer(test, browser, "regular"))
			console.log(`Verified ${test.name} (${test.items.join(", ")})`)
		}
	}
} finally {
	await browser.close()
	await rm(localRegistry, { recursive: true, force: true })
}
if (values.report) await writeFile(resolve(values.report), `${JSON.stringify({ passed: true, cases: results }, null, 2)}\n`)
