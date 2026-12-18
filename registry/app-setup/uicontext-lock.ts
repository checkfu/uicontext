// Records which UiContext items this app installed, at which commit, and a hash of every file as it
// was installed, in uicontext.lock.json. Commit the lock with the files: an update then shows the new
// commit next to the source it changed, and `status` lists the installed files you have edited since.
// A file copied by hand, from no recorded item, is given the commit it came from with `adopt`.
//
//   node scripts/uicontext-lock.ts record <sha> app-setup app-bootstrap app-shell
//   node scripts/uicontext-lock.ts adopt <sha> src/ui/uicontext/components/Composer.ts
//   node scripts/uicontext-lock.ts status
//
// Run it with Node 22.18 or later, or Bun. `--registry <path or URL>` reads another registry.json
// instead of the one on GitHub at <sha>.
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const LOCK = "uicontext.lock.json"
const REPOSITORY = "checkfu/uicontext"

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
interface LockItem {
	readonly ref: string
	readonly files: Readonly<Record<string, string>>
}
/** A file copied by hand: the commit it came from, and its hash as it was copied. */
interface Adopted {
	readonly ref: string
	readonly hash: string
}
interface Lock {
	readonly registry: string
	readonly items: Readonly<Record<string, LockItem>>
	/** installed files no recorded item brought, each with the commit it came from */
	readonly adopted?: Readonly<Record<string, Adopted>>
}

const usage = `Usage:
  node scripts/uicontext-lock.ts record <sha> <item...> [--registry <path or URL>]
  node scripts/uicontext-lock.ts adopt <sha> <file...>
  node scripts/uicontext-lock.ts status`

const fail = (message: string): never => {
	console.error(message)
	process.exit(1)
}

const hash = (path: string) => `sha256-${createHash("sha256").update(readFileSync(path)).digest("base64")}`

/** `~/src/ui/…` is the app's `src/ui/…`. */
const local = (target: string) => (target.startsWith("~/") ? target.slice(2) : target)

const readLock = (cwd: string): Lock => {
	if (!existsSync(join(cwd, LOCK))) return { registry: REPOSITORY, items: {} }
	const parsed: unknown = JSON.parse(readFileSync(join(cwd, LOCK), "utf8"))
	// the lock is this script's own file, committed with the app: read as what it writes
	const lock = parsed as Lock
	return lock
}

const sorted = <A>(record: Readonly<Record<string, A>>): Record<string, A> =>
	Object.fromEntries(Object.entries(record).toSorted(([a], [b]) => a.localeCompare(b)))

const writeLock = (cwd: string, lock: Lock) => {
	const adopted = lock.adopted ?? {}
	writeFileSync(
		join(cwd, LOCK),
		`${JSON.stringify({ registry: lock.registry, items: sorted(lock.items), ...(Object.keys(adopted).length ? { adopted: sorted(adopted) } : {}) }, null, 2)}\n`,
	)
}

const loadRegistry = async (source: string): Promise<ReadonlyArray<RegistryItem>> => {
	const text = /^https?:\/\//u.test(source)
		? await fetch(source).then((response) =>
				response.ok ? response.text() : fail(`Couldn't read ${source}: ${response.status} ${response.statusText}`),
			)
		: readFileSync(source, "utf8")
	const parsed: unknown = JSON.parse(text)
	const items: unknown =
		typeof parsed === "object" && parsed !== null && "items" in parsed && Array.isArray(parsed.items)
			? parsed.items
			: fail(`${source} isn't a registry.json: it has no items.`)
	// each item is read by name, path, target and what it depends on: a file that lacks one fails there
	const registry = items as ReadonlyArray<RegistryItem>
	return registry
}

const record = async (cwd: string, ref: string, names: ReadonlyArray<string>, registry: string | undefined) => {
	if (names.length === 0) fail(usage)
	const items = await loadRegistry(registry ?? `https://raw.githubusercontent.com/${REPOSITORY}/${ref}/registry.json`)
	const lock = readLock(cwd)
	const next: Record<string, LockItem> = { ...lock.items }
	// an item installs the items it depends on, so the lock records those too
	const installed = [...names]
	for (const name of installed) {
		const item = items.find((candidate) => candidate.name === name) ?? fail(`No item named ${name} in the registry at ${ref}.`)
		for (const dependency of item.registryDependencies ?? []) {
			const needed = dependency.slice(dependency.lastIndexOf("/") + 1).replace(/\.json$/u, "")
			if (!installed.includes(needed)) installed.push(needed)
		}
		const files: Record<string, string> = {}
		for (const file of item.files) {
			const path = local(file.target)
			if (!existsSync(join(cwd, path))) fail(`${path} from ${name} isn't installed. Run the add command first.`)
			files[path] = hash(join(cwd, path))
		}
		next[name] = { ref, files: sorted(files) }
	}
	// a file an item brings is the item's now: it is no longer one copied by hand
	const adopted = Object.fromEntries(Object.entries(lock.adopted ?? {}).filter(([path]) => !Object.values(next).some((item) => Object.hasOwn(item.files, path))))
	writeLock(cwd, { registry: lock.registry, items: next, adopted })
	console.log(`Recorded ${installed.join(", ")} at ${ref} in ${LOCK}.`)
}

/** Gives files copied by hand the commit they came from, so an update can tell your edits from upstream's. */
const adopt = (cwd: string, ref: string, paths: ReadonlyArray<string>) => {
	if (paths.length === 0) fail(usage)
	const lock = readLock(cwd)
	const adopted: Record<string, Adopted> = { ...lock.adopted }
	for (const path of paths) {
		if (!existsSync(join(cwd, path))) fail(`${path} isn't a file in this app.`)
		adopted[path] = { ref, hash: hash(join(cwd, path)) }
	}
	writeLock(cwd, { registry: lock.registry, items: lock.items, adopted })
	console.log(`Recorded ${paths.length === 1 ? paths[0] : `${paths.length} files`} as copied from ${ref} in ${LOCK}.`)
}

interface Change {
	readonly item: string
	readonly path: string
	readonly change: "missing" | "edited"
}

/** One installed file against what was recorded: a change when its content differs or it is gone. */
const changeOf = (item: string, path: string, recorded: string, cwd: string): ReadonlyArray<Change> =>
	!existsSync(join(cwd, path))
		? [{ item, path, change: "missing" }]
		: hash(join(cwd, path)) === recorded
			? []
			: [{ item, path, change: "edited" }]

/** Every installed file whose content differs from what was recorded, or that is gone. */
const changes = (cwd: string, lock: Lock): ReadonlyArray<Change> => [
	...Object.entries(lock.items).flatMap(([name, item]) =>
		Object.entries(item.files).flatMap(([path, recorded]) => changeOf(name, path, recorded, cwd)),
	),
	...Object.entries(lock.adopted ?? {}).flatMap(([path, { hash: recorded }]) => changeOf("adopted", path, recorded, cwd)),
]

const status = (cwd: string) => {
	const lock = readLock(cwd)
	const names = Object.keys(lock.items)
	if (names.length === 0 && Object.keys(lock.adopted ?? {}).length === 0) return console.log(`Nothing recorded in ${LOCK} yet.`)
	for (const name of names.toSorted()) console.log(`${name} @ ${lock.items[name]?.ref ?? ""}`)
	for (const [path, { ref }] of Object.entries(lock.adopted ?? {}).toSorted(([a], [b]) => a.localeCompare(b))) console.log(`${path} @ ${ref}  (copied by hand)`)
	const found = changes(cwd, lock)
	if (found.length === 0) return console.log("Every installed file is as it was installed.")
	console.log("\nChanged since install (keep these edits when you update):")
	for (const { item, path, change } of found) console.log(`  ${change.padEnd(8)}${path}  (${item})`)
}

const flags = new Set(["--registry"])
const [command, ...rest] = process.argv.slice(2)
const value = (name: string): string | undefined => {
	const at = rest.indexOf(name)
	return at === -1 ? undefined : rest[at + 1]
}
const registry = value("--registry")
const args = rest.filter((arg, index) => arg !== "--dry-run" && !flags.has(arg) && !flags.has(rest[index - 1] ?? ""))
const cwd = process.cwd()

if (command === "record") {
	const [ref, ...names] = args
	await record(cwd, ref ?? fail(usage), names, registry)
} else if (command === "adopt") {
	const [ref, ...paths] = args
	adopt(cwd, ref ?? fail(usage), paths)
} else if (command === "status") {
	status(cwd)
} else {
	fail(usage)
}
