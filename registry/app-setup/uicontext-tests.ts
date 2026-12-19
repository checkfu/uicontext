// Brings the kit's own tests for the items this app installed into test/uicontext/, importing the
// installed copy under src/ui/uicontext: the first thing to run after `update`, and after an edit
// inside a piece.
//
//   node scripts/uicontext-tests.ts add app-bootstrap app-shell
//   node scripts/uicontext-tests.ts add --commit 7e6327ed app-shell
//   node scripts/uicontext-tests.ts add --source ../uicontext app-shell
//
// The tests of an item, and of the items it installed with, come from the commit uicontext.lock.json
// records for it, or from --commit when the lock has nothing for it. They are read from GitHub, or,
// with `--source <dir>`, from a checkout of the repository with git. A test is an item's when it
// imports a file the registry gives to that item: Avatar.ts belongs to avatar, not to the items that
// share it. A test is skipped, and the script says why, when it needs a file of the kit this app
// hasn't installed, a package the app lacks, or the repository itself; of each package it lacks, the
// script names the version the kit develops with. It writes under test/uicontext, and, beside the
// Vite config, the kit's vitest.config.ts (an app with its own keeps it); it replaces a file that
// differs from the kit's only with --overwrite.
//
// Run it with Node 22.18 or later, or Bun. `--source` needs git on the path. GITHUB_TOKEN, if set,
// goes to GitHub's API, which limits an address that asks too often.
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, posix, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const LOCK = "uicontext.lock.json"
const REPOSITORY = "checkfu/uicontext"
/** the harness the kit's tests share: the one file beside them that ships too */
const HARNESS = "test/kit-harness.ts"
/** the Vitest config the kit's tests run with, in the repository and written at an app's root */
const CONFIG = "registry/app-setup/vitest.config.ts"
/** where an app keeps the kit's `src/…`, and where this script writes the tests */
const COMPONENTS = "src/ui/uicontext/components"
const TESTS = "test/uicontext"

interface RegistryFile {
	readonly path: string
	readonly target: string
}
interface RegistryItem {
	readonly name: string
	readonly files: ReadonlyArray<RegistryFile>
	/** the items it installs with it: "checkfu/uicontext/button" or "https://uicontext.com/r/button.json" */
	readonly registryDependencies?: ReadonlyArray<string>
}
interface Lock {
	readonly items: Readonly<Record<string, { readonly ref: string }>>
}
/** A file of the kit's repository, as it is at a commit. */
export interface KitFile {
	readonly path: string
	readonly source: string
}
/** Where a commit's registry.json and tests are read: GitHub, or a checkout with `--source`. */
interface Source {
	registry: (ref: string) => Promise<ReadonlyArray<RegistryItem>>
	/** every test an app can run at the commit, and the harness */
	tests: (ref: string) => Promise<ReadonlyArray<KitFile>>
	/** one file of the repository at the commit */
	file: (ref: string, path: string) => Promise<string>
}

const usage = `Usage:
  node scripts/uicontext-tests.ts add <item...> [--commit <sha>] [--source <dir>] [--overwrite]`

/** The tests an app can run: under test/, outside the folders that need the repository's own harnesses. The harness is read with them. */
const isKitTest = (path: string) =>
	path === HARNESS || /^test\/(?!browser\/|hosts\/|templates\/).+\.test\.ts$/u.test(path)

/** The items of a registry.json: outside data, checked for its one shape, then read by name. */
const itemsOf = (text: string, from: string): ReadonlyArray<RegistryItem> => {
	const parsed: unknown = JSON.parse(text)
	if (typeof parsed !== "object" || parsed === null || !("items" in parsed) || !Array.isArray(parsed.items)) {
		throw new Error(`${from} isn't a registry.json: it has no items.`)
	}
	// each item is read by name, path and what it depends on: one that lacks these fails there
	return parsed.items as ReadonlyArray<RegistryItem>
}

const readLock = (cwd: string): Lock => {
	const path = join(cwd, LOCK)
	// the lock is the lock script's own file, committed with the app: read as what it writes
	return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Lock) : { items: {} }
}

/** `task` over every item, `atOnce` at a time. */
const pooled = async <A, B>(items: ReadonlyArray<A>, atOnce: number, task: (item: A) => Promise<B>): Promise<ReadonlyArray<B>> => {
	const queue = [...items]
	const done: Array<B> = []
	const worker = async () => {
		for (let item = queue.shift(); item !== undefined; item = queue.shift()) done.push(await task(item))
	}
	await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, worker))
	return done
}

/** Sent to GitHub's API, to raise the rate limit on a shared address: `GITHUB_TOKEN`. */
const token = process.env["GITHUB_TOKEN"]
const headers = token === undefined ? {} : { Authorization: `Bearer ${token}` }

const fromGitHub = (): Source => {
	const raw = async (ref: string, path: string) => {
		const response = await fetch(`https://raw.githubusercontent.com/${REPOSITORY}/${encodeURIComponent(ref)}/${path}`)
		if (!response.ok) throw new Error(`Couldn't read ${path} at ${ref}: ${response.status} ${response.statusText}.`)
		return response.text()
	}
	return {
		registry: async (ref) => itemsOf(await raw(ref, "registry.json"), `${ref}:registry.json`),
		file: raw,
		tests: async (ref) => {
			const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/git/trees/${encodeURIComponent(ref)}?recursive=1`, { headers })
			if (!response.ok) throw new Error(`Couldn't list the kit's files at ${ref}: ${response.status} ${response.statusText}.`)
			const tree = (await response.json()) as {
				readonly tree?: ReadonlyArray<{ readonly path: string; readonly type: string }>
				readonly truncated?: boolean
			}
			if (tree.truncated === true) throw new Error(`GitHub's listing of the kit's files at ${ref} is cut short.`)
			const paths = (tree.tree ?? []).filter(({ path, type }) => type === "blob" && isKitTest(path)).map(({ path }) => path).sort()
			// a few hundred small files: read together, a dozen at a time
			return pooled(paths, 12, async (path) => ({ path, source: await raw(ref, path) }))
		},
	}
}

const fromCheckout = (dir: string): Source => {
	const git = (args: ReadonlyArray<string>, input?: string) => {
		const run = spawnSync("git", ["-C", dir, ...args], { input, maxBuffer: 1 << 28 })
		if (run.error !== undefined) throw new Error(`git is needed for --source: ${run.error.message}`)
		if (run.status !== 0) throw new Error(`git ${args[0]} failed in ${dir}:\n${run.stderr.toString("utf8").trim()}`)
		return run.stdout
	}
	return {
		registry: async (ref) => itemsOf(git(["show", `${ref}:registry.json`]).toString("utf8"), `${ref}:registry.json in ${dir}`),
		file: async (ref, path) => git(["show", `${ref}:${path}`]).toString("utf8"),
		tests: async (ref) => {
			const paths = git(["ls-tree", "-r", "--name-only", ref, "--", "test"]).toString("utf8").split("\n").filter(isKitTest)
			// one process reads them all: `git show` for each of hundreds of tests takes seconds
			const out = git(["cat-file", "--batch"], `${paths.map((path) => `${ref}:${path}`).join("\n")}\n`)
			let at = 0
			return paths.map((path) => {
				// `<sha> blob <size>`, then the file's `<size>` bytes and a newline
				const end = out.indexOf(10, at)
				const header = out.subarray(at, end).toString("utf8")
				const size = /^\w+ blob (\d+)$/u.exec(header)?.[1]
				if (size === undefined) throw new Error(`Couldn't read ${path} at ${ref} from ${dir}: ${header}`)
				const length = Number(size)
				const from = end + 1
				at = from + length + 1
				return { path, source: out.subarray(from, from + length).toString("utf8") }
			})
		},
	}
}

const QUOTED = String.raw`(["'])([^"'\n]+)\1`
/** The ways a file imports, read with patterns since the script has no parser. Each ends in the same two groups: the quote, then the specifier. */
const IMPORTS = [
	// `import "./base.css"`
	new RegExp(String.raw`^[ \t]*import\s*${QUOTED}`, "gmd"),
	// `import { a } from "…"`, `import type { A } from "…"`, `export { a } from "…"`, `export * as ns from "…"`
	new RegExp(String.raw`^[ \t]*(?:import|export)\b[\w*\s{},]*?\bfrom\s*${QUOTED}`, "gmd"),
	// `import("…")`
	new RegExp(String.raw`\bimport\s*\(\s*${QUOTED}`, "gmd"),
]

interface Import {
	readonly specifier: string
	/** where the specifier starts in the source */
	readonly at: number
}

/** A file only a Native item installs: the app setup's Vitest config compiles StyleX, not React Native's sources. */
const NATIVE = /^src\/(?:native\/|templates\/[^/]+\/native\/)/u

/** What ties a test to the kit's repository, where it finds files no app has: its own location, the working directory, or its git. */
const readsRepository =
	/import\.meta\.(?:url|dirname)|__dirname|\b(?:execFile|execFileSync|exec|spawn|spawnSync)\(\s*["']git["']|\b(?:readFileSync|readdirSync|existsSync|statSync|readFile|readdir)\(\s*["'`](?:src|www|scripts|tokens|registry|test|verification|examples|packages|public)\//u

/** Whether `at` sits inside a string or a comment: its line has an open quote or a `//` before it. */
const insideWords = (source: string, at: number): boolean => {
	const before = source.slice(source.lastIndexOf("\n", at) + 1, at)
	return (before.match(/["'`]/gu) ?? []).length % 2 === 1 || before.includes("//")
}

const importsOf = (source: string): ReadonlyArray<Import> =>
	IMPORTS.flatMap((pattern) =>
		[...source.matchAll(pattern)].flatMap((match) => {
			const specifier = match[2]
			const at = match.indices?.[2]?.[0]
			return specifier !== undefined && at !== undefined && !insideWords(source, match.index) ? [{ specifier, at }] : []
		}),
	).sort((a, b) => a.at - b.at)

/** The file of the repository a relative import names, from the file that imports it. */
const repoPath = (from: string, specifier: string) => posix.normalize(posix.join(posix.dirname(from), specifier))

/** Where an import lands in an app: the kit's `src/…` under the components folder, the harness beside the test. Anything else has no place. */
const inApp = (path: string) =>
	path === HARNESS ? `${TESTS}/kit-harness.ts` : path.startsWith("src/") ? `${COMPONENTS}/${path.slice(4)}` : undefined

/** A test as it runs in an app: what it imports of the kit points where the app has it. */
const rewrite = (file: KitFile): string => {
	let out = ""
	let end = 0
	for (const { specifier, at } of importsOf(file.source)) {
		const target = inApp(repoPath(file.path, specifier))
		if (target === undefined) continue
		const relative = posix.relative(TESTS, target)
		out += file.source.slice(end, at) + (relative.startsWith(".") ? relative : `./${relative}`)
		end = at + specifier.length
	}
	return out + file.source.slice(end)
}

/** Whether a package is installed where Node looks from `from`: a node_modules at or above it holds the package. */
const hasPackageFrom = (from: string, name: string): boolean => {
	for (let dir = from; ; dir = dirname(dir)) {
		if (existsSync(join(dir, "node_modules", name, "package.json"))) return true
		if (dirname(dir) === dir) return false
	}
}

/** An item, and those it installs with it, in a commit's registry.json. */
const closure = (items: ReadonlyArray<RegistryItem>, name: string): ReadonlyArray<RegistryItem> => {
	const byName = new Map(items.map((item) => [item.name, item]))
	const brought: Array<RegistryItem> = []
	const visit = (next: string) => {
		const item = byName.get(next)
		if (item === undefined) throw new Error(`No item named ${next} in the registry.`)
		if (brought.some((one) => one.name === next)) return
		brought.push(item)
		for (const dependency of item.registryDependencies ?? []) visit(dependency.slice(dependency.lastIndexOf("/") + 1).replace(/\.json$/u, ""))
	}
	visit(name)
	return brought
}

export interface Options {
	/** the app's directory: the one that holds package.json and, once the lock script ran, the lock */
	readonly cwd: string
	readonly names: ReadonlyArray<string>
	/** the commit for an item the lock records nothing for */
	readonly commit: string | undefined
	/** a checkout of the repository, whose git reads the commits instead of GitHub */
	readonly source: string | undefined
	/** replace a file under test/uicontext that differs from the kit's */
	readonly overwrite: boolean
}

export interface Report {
	/** where each named item's tests were read: the item and its commit */
	readonly commits: ReadonlyArray<{ readonly item: string; readonly ref: string }>
	/** written under test/uicontext */
	readonly written: ReadonlyArray<string>
	/** already there, as the kit has them */
	readonly unchanged: ReadonlyArray<string>
	/** there in another form, and left alone: `--overwrite` takes the kit's */
	readonly kept: ReadonlyArray<string>
	/** left out, with what each needs before it can run in this app */
	readonly skipped: ReadonlyArray<{ readonly path: string; readonly needs: ReadonlyArray<string> }>
	/** the version the kit develops with, of each package a skipped test needs and this app lacks */
	readonly versions: Readonly<Record<string, string>>
}

/** Brings the tests of the named items into test/uicontext: what was written, and what was left out and why. */
export const add = async (options: Options): Promise<Report> => {
	const { cwd, names, commit, overwrite } = options
	if (names.length === 0) throw new Error(usage)
	const lock = readLock(cwd)
	const read = options.source === undefined ? fromGitHub() : fromCheckout(resolve(options.source))
	const cached = <A>(cache: Map<string, Promise<A>>, key: string, load: () => Promise<A>): Promise<A> => {
		let loaded = cache.get(key)
		if (loaded === undefined) cache.set(key, (loaded = load()))
		return loaded
	}
	const registries = new Map<string, Promise<ReadonlyArray<RegistryItem>>>()
	const registryAt = (ref: string) => cached(registries, ref, () => read.registry(ref))

	// the commit each item is read at: the one the lock records for it, else --commit, else the named item's own
	const commits: Array<{ readonly item: string; readonly ref: string }> = []
	const items = new Map<string, string>()
	for (const name of new Set(names)) {
		const ref = lock.items[name]?.ref ?? commit
		if (ref === undefined) {
			throw new Error(`${LOCK} records no commit for ${name}. Record it (node scripts/uicontext-lock.ts record <sha> ${name}), or pass --commit <sha>.`)
		}
		commits.push({ item: name, ref })
		for (const item of closure(await registryAt(ref), name)) {
			if (items.has(item.name)) continue
			const at = lock.items[item.name]?.ref ?? commit ?? ref
			if (!(await registryAt(at)).some((one) => one.name === item.name)) throw new Error(`No item named ${item.name} at ${at} in the registry.`)
			items.set(item.name, at)
		}
	}
	// the items read at one commit share its tests: each test is looked at once, for all of them
	const membersAt = new Map<string, ReadonlySet<string>>()
	for (const [item, ref] of items) membersAt.set(ref, new Set([...(membersAt.get(ref) ?? []), item]))

	const testsAt = new Map<string, Promise<ReadonlyArray<KitFile>>>()
	const packagesAt = new Map<string, Promise<Record<string, unknown>>>()
	const shipped = new Map<string, string>()
	const skipped: Array<{ readonly path: string; readonly needs: ReadonlyArray<string> }> = []
	const lacking = new Set<string>()
	let harness: KitFile | undefined
	for (const [ref, members] of membersAt) {
		// the registry gives a file to the item that lists it with the fewest files: Avatar.ts belongs to
		// avatar, not to the items it shares with
		const owner = new Map<string, { readonly item: string; readonly size: number }>()
		for (const one of await registryAt(ref)) {
			for (const { path } of one.files) {
				const current = owner.get(path)
				if (current === undefined || one.files.length < current.size) owner.set(path, { item: one.name, size: one.files.length })
			}
		}
		/** What keeps a file of the kit from running in this app: nothing, or the imports it needs. */
		const needsOf = (file: KitFile): ReadonlyArray<string> => {
			const needs = new Set<string>()
			if (readsRepository.test(file.source)) needs.add("the kit's repository, which it reads")
			for (const { specifier } of importsOf(file.source)) {
				const path = specifier.startsWith(".") ? repoPath(file.path, specifier) : undefined
				if (path === undefined) {
					if (specifier.startsWith("node:")) continue
					const name = specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/")
					if (!hasPackageFrom(cwd, name)) {
					needs.add(`the package ${name}, which this app hasn't installed`)
					lacking.add(name)
				}
				} else if (path !== HARNESS) {
					const installed = inApp(path)
					if (installed === undefined) needs.add(`${specifier}, which only the kit's repository has`)
					else if (NATIVE.test(path)) needs.add(`${path}, a Native piece, which the app setup's Vitest config can't compile`)
					else if (!existsSync(join(cwd, installed))) {
						const item = owner.get(path)?.item
						needs.add(`${path}, which this app hasn't installed${item === undefined ? "" : `: the ${item} item brings it`}`)
					}
				}
			}
			return [...needs]
		}
		const tests = await cached(testsAt, ref, () => read.tests(ref))
		const shared = tests.find((file) => file.path === HARNESS)
		// what the harness needs, every test that imports it needs
		const sharedNeeds = shared === undefined ? [`${HARNESS}, which the kit has no copy of at ${ref}`] : needsOf(shared)
		for (const test of tests) {
			if (test.path === HARNESS) continue
			const paths = importsOf(test.source).map(({ specifier }) => (specifier.startsWith(".") ? repoPath(test.path, specifier) : undefined))
			// a test of these items imports a file the registry gives to one of them
			if (!paths.some((path) => path !== undefined && members.has(owner.get(path)?.item ?? ""))) continue
			const needsHarness = paths.includes(HARNESS)
			const needs = [...needsOf(test), ...(needsHarness ? sharedNeeds : [])]
			if (needs.length > 0) skipped.push({ path: test.path, needs })
			else {
				if (needsHarness && harness === undefined && shared !== undefined) harness = shared
				const target = `${TESTS}/${posix.basename(test.path)}`
				if (!shipped.has(target)) shipped.set(target, rewrite(test))
			}
		}
	}

	const files = new Map<string, string>(shipped)
	if (harness !== undefined) files.set(`${TESTS}/kit-harness.ts`, rewrite(harness))
	// the tests run with the app's Vite config: the kit's Vitest config is written beside it, unless the app has one
	const ref = commits[0]?.ref
	if (files.size > 0 && ref !== undefined) files.set("vitest.config.ts", await read.file(ref, CONFIG))
	// what a skipped test lacks, at the version the kit develops with
	const versions: Record<string, string> = {}
	for (const name of [...lacking].sort()) {
		const manifest = await cached(packagesAt, ref ?? "", async () => JSON.parse(await read.file(ref ?? "", "package.json")) as Record<string, unknown>)
		const listed = [manifest["devDependencies"], manifest["dependencies"]].find((group) => typeof group === "object" && group !== null && name in group)
		versions[name] = typeof listed === "object" && listed !== null ? String((listed as Record<string, unknown>)[name]) : "latest"
	}
	const written: string[] = []
	const unchanged: string[] = []
	const kept: string[] = []
	const writing = new Map<string, string>()
	for (const [target, source] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
		const path = join(cwd, target)
		const current = existsSync(path) ? readFileSync(path, "utf8") : undefined
		if (current === source) unchanged.push(target)
		else if (current !== undefined && overwrite !== true) kept.push(target)
		else {
			written.push(target)
			writing.set(target, source)
		}
	}
	if (written.length > 0) {
		mkdirSync(join(cwd, TESTS), { recursive: true })
		for (const [target, source] of writing) writeFileSync(join(cwd, target), source)
	}
	return { commits, written, unchanged, kept, skipped: skipped.sort((a, b) => a.path.localeCompare(b.path)), versions }
}

/**
 * The major version of npm here, or undefined without npm. 10 and older can't install Vitest 5 at
 * all: it stops with "Cannot read properties of null (reading 'edgesOut')", in any app.
 */
const npmMajor = (): number | undefined => {
	const run = spawnSync("npm", ["--version"], { encoding: "utf8" })
	const major = /^(\d+)/u.exec(run.stdout.trim())?.[1]
	return run.status === 0 && major !== undefined ? Number(major) : undefined
}

/** The report as the script prints it: one line per commit, then one per file. */
export const linesOf = (report: Report): ReadonlyArray<string> => [
	...report.commits.map(({ item, ref }) => `${item} at ${ref}`),
	...[
		...report.written.map((path) => `${"copied".padEnd(11)}${path}`),
		...report.unchanged.map((path) => `${"unchanged".padEnd(11)}${path}`),
		...report.kept.map((path) => `${"kept".padEnd(11)}${path}  (differs from the kit's: --overwrite takes the kit's)`),
		// three say enough; the rest of a long list would only run off the screen
		...report.skipped.map(({ path, needs }) => `${"skipped".padEnd(11)}${path}  (needs ${needs.slice(0, 3).join("; ")}${needs.length > 3 ? `; and ${needs.length - 3} more` : ""})`),
	].sort(),
]

const main = async (args: ReadonlyArray<string>) => {
	const flags = new Set(["--commit", "--source"])
	const [command, ...rest] = args
	const value = (name: string): string | undefined => {
		const at = rest.indexOf(name)
		return at === -1 ? undefined : rest[at + 1]
	}
	const names = rest.filter((arg, index) => arg !== "--overwrite" && !flags.has(arg) && !flags.has(rest[index - 1] ?? ""))
	if (command !== "add" || names.length === 0) throw new Error(usage)
	const report = await add({
		cwd: process.cwd(),
		names,
		commit: value("--commit"),
		source: value("--source"),
		overwrite: rest.includes("--overwrite"),
	})
	for (const line of linesOf(report)) console.log(line)
	if (Object.keys(report.versions).length > 0) {
		// npm's own form; with another package manager, the same packages
		console.log(`\nInstall what a skipped test needs, then run this again:\n  npm install -D ${Object.entries(report.versions).map(([name, version]) => `${name}@${version}`).join(" ")}`)
		const major = npmMajor()
		if (major !== undefined && major <= 10) {
			console.log(`npm ${major} can't install Vitest 5: it stops with "Cannot read properties of null (reading 'edgesOut')". Update it first, then run the line:\n  npm install -g npm@11`)
		}
	}
	const runnable = report.written.length + report.unchanged.length + report.kept.length
	if (runnable > 0) console.log(`\nRun them:\n  npx vitest run ${TESTS}`)
	else if (report.skipped.length > 0) console.log(`\nNo test of ${names.join(", ")} can run in this app yet.`)
	else console.log(`\nThe kit has no test of ${names.join(", ")} at ${[...new Set(report.commits.map(({ ref }) => ref))].join(", ")}.`)
}

// Run as a program, `node scripts/uicontext-tests.ts`. Node has no `import.meta.main`, so the entry is compared instead.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	try {
		await main(process.argv.slice(2))
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error))
		process.exitCode = 1
	}
}
