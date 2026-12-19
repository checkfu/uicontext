// Records which UiContext items this app installed, at which commit, and a hash of every file as it
// was installed, in uicontext.lock.json. Commit the lock with the files: `update` then brings an
// item's newer commit in with a three-way merge, and `status` lists the installed files you have
// edited since. A file copied by hand, from no recorded item, is given the commit it came from with
// `adopt`.
//
//   node scripts/uicontext-lock.ts record <sha> app-setup app-bootstrap app-shell
//   node scripts/uicontext-lock.ts update <sha> app-setup app-bootstrap app-shell
//   node scripts/uicontext-lock.ts adopt <sha> src/ui/uicontext/components/Composer.ts
//   node scripts/uicontext-lock.ts status
//
// Run it with Node 22.18 or later, or Bun. `--registry <path or URL>` reads another registry.json;
// `--source <dir>` reads a commit's files from a checkout instead of GitHub. It needs git on the
// path.
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"
import { spawnSync } from "node:child_process"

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
  node scripts/uicontext-lock.ts record <sha> <item...> [--registry <path or URL>] [--source <dir>]
  node scripts/uicontext-lock.ts update <sha> <item...> [--registry <path or URL>] [--source <dir>] [--dry-run]
  node scripts/uicontext-lock.ts adopt <sha> <file...>
  node scripts/uicontext-lock.ts status`

const fail = (message: string): never => {
	console.error(message)
	process.exit(1)
}

const hashText = (text: string) => `sha256-${createHash("sha256").update(text).digest("base64")}`
const hash = (path: string) => hashText(readFileSync(path, "utf8"))

/** `~/src/ui/…` is the app's `src/ui/…`. */
const local = (target: string) => (target.startsWith("~/") ? target.slice(2) : target)

/** Whether `path` is `root` itself or inside it. */
const inside = (root: string, path: string) => {
	const to = relative(root, path)
	return to === "" || (!to.startsWith("..") && !isAbsolute(to))
}

/** Whether two texts are the same file: line endings are the checkout's business, not an edit. */
const same = (a: string, b: string) => a === b || a.replaceAll("\r\n", "\n") === b.replaceAll("\r\n", "\n")

/** Writes a file, and the folders on its way: an item's newer commit may bring a file into a folder the app doesn't have yet. */
const write = (path: string, text: string) => {
	mkdirSync(dirname(path), { recursive: true })
	writeFileSync(path, text)
}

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
	return itemsOf(text, source)
}

/** The items of a registry.json: outside data, checked for its one shape, then read by name. */
const itemsOf = (text: string, from: string): ReadonlyArray<RegistryItem> => {
	const parsed: unknown = JSON.parse(text)
	const items: unknown =
		typeof parsed === "object" && parsed !== null && "items" in parsed && Array.isArray(parsed.items)
			? parsed.items
			: fail(`${from} isn't a registry.json: it has no items.`)
	// each item is read by name, path, target and what it depends on: a file that lacks one fails there
	const registry = items as ReadonlyArray<RegistryItem>
	return registry
}

/** Where a commit's registry.json and files are read: GitHub, or a checkout with `--source`. */
interface Source {
	registry: (ref: string) => Promise<ReadonlyArray<RegistryItem>>
	file: (ref: string, path: string) => Promise<string>
}
const fromGitHub = (): Source => ({
	registry: (ref) => loadRegistry(`https://raw.githubusercontent.com/${REPOSITORY}/${ref}/registry.json`),
	file: async (ref, path) => {
		const response = await fetch(`https://raw.githubusercontent.com/${REPOSITORY}/${ref}/${path}`)
		if (!response.ok) fail(`Couldn't read ${path} at ${ref}: ${response.status} ${response.statusText}.`)
		return response.text()
	},
})
const fromCheckout = (dir: string): Source => {
	const show = (...args: ReadonlyArray<string>) => {
		const run = spawnSync("git", ["-C", dir, "show", ...args], { encoding: "utf8" })
		if (run.status !== 0) fail(`Couldn't read ${args.at(-1)} from ${dir}:\n${run.stderr.trim()}`)
		return run.stdout
	}
	return {
		registry: async (ref) => itemsOf(show(`${ref}:registry.json`), `${ref}:registry.json in ${dir}`),
		file: async (ref, path) => show(`${ref}:${path}`),
	}
}

const dependencyClosure = (items: ReadonlyArray<RegistryItem>, names: ReadonlyArray<string>): ReadonlyArray<RegistryItem> => {
	const byName = new Map(items.map((item) => [item.name, item]))
	const brought: Array<RegistryItem> = []
	const visit = (name: string) => {
		if (brought.some((item) => item.name === name)) return
		const item = byName.get(name) ?? fail(`No item named ${name}.`)
		brought.push(item)
		for (const dependency of item.registryDependencies ?? []) visit(dependency.slice(dependency.lastIndexOf("/") + 1).replace(/\.json$/u, ""))
	}
	names.forEach(visit)
	return brought
}

/** Records the named items and what they install with at `ref`, hashing each file as it is now. */
const writeRecord = (cwd: string, lock: Lock, ref: string, items: ReadonlyArray<RegistryItem>, touched: ReadonlyArray<string>) => {
	const next: Record<string, LockItem> = { ...lock.items }
	for (const item of items) {
		const files: Record<string, string> = {}
		for (const file of item.files) {
			const path = local(file.target)
			if (!existsSync(join(cwd, path))) fail(`${path} from ${item.name} isn't installed. Run the add command first.`)
			files[path] = hash(join(cwd, path))
		}
		next[item.name] = { ref, files: sorted(files) }
	}
	// a file an item brings is the item's now: it is no longer one copied by hand
	const adopted = Object.fromEntries(
		Object.entries(lock.adopted ?? {}).filter(([path]) => !touched.includes(path) && !Object.values(next).some((item) => Object.hasOwn(item.files, path))),
	)
	writeLock(cwd, { registry: lock.registry, items: next, adopted })
	console.log(`Recorded ${items.map((item) => item.name).join(", ")} at ${ref} in ${LOCK}.`)
}

/** The items of a commit's registry.json: the one `--registry` names, else the source's at `ref`. */
const itemsAt = async (ref: string, registry: string | undefined, source: string | undefined): Promise<ReadonlyArray<RegistryItem>> =>
	registry === undefined
		? await (source === undefined ? fromGitHub() : fromCheckout(resolve(source))).registry(ref)
		: await loadRegistry(registry)

const record = async (cwd: string, ref: string, names: ReadonlyArray<string>, registry: string | undefined, source: string | undefined) => {
	const items = dependencyClosure(await itemsAt(ref, registry, source), names)
	const lock = readLock(cwd)
	for (const item of items) {
		for (const file of item.files) {
			if (!existsSync(join(cwd, local(file.target)))) fail(`${local(file.target)} from ${item.name} isn't installed. Run the add command first.`)
		}
	}
	writeRecord(cwd, lock, ref, items, [])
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

/**
 * One three-way merge with git: the merged text, and how many hunks carry conflict markers. The
 * three are merged with one line ending, whatever the checkout gave, and the result keeps yours.
 */
const mergeFile = (ours: string, base: string, theirs: string, oldRef: string, ref: string): { text: string; conflicts: number } => {
	const unix = (text: string) => text.replaceAll("\r\n", "\n")
	const work = mkdtempSync(join(tmpdir(), "uicontext-merge-"))
	let problem: string | undefined
	let merged: { text: string; conflicts: number } = { text: ours, conflicts: 0 }
	try {
		for (const [name, text] of [["ours", ours], ["base", base], ["theirs", theirs]] as const) writeFileSync(join(work, name), unix(text))
		const run = spawnSync(
			"git",
			["merge-file", "-p", "-L", "yours", "-L", oldRef === "" ? "installed" : oldRef, "-L", ref, join(work, "ours"), join(work, "base"), join(work, "theirs")],
			{ encoding: "utf8", maxBuffer: 1 << 24 },
		)
		// the exit status counts the hunks that conflict; a larger one is git itself failing
		if (run.error !== undefined) problem = `git is needed for a merge: ${run.error.message}.`
		else if ((run.status ?? 255) > 127) problem = `git merge-file failed:\n${run.stderr.trim()}`
		else merged = { text: run.stdout, conflicts: run.status ?? 0 }
	} finally {
		rmSync(work, { recursive: true, force: true })
	}
	// said after the scratch files are gone, since it leaves
	if (problem !== undefined) return fail(problem)
	return { text: ours.includes("\r\n") ? merged.text.replaceAll("\n", "\r\n") : merged.text, conflicts: merged.conflicts }
}

interface Outcome {
	readonly mark: string
	readonly note: string
}

/**
 * Brings the named items' newer commit in. A file you haven't edited is replaced; your edits are
 * merged with upstream's; a file both sides changed on the same lines is written with conflict
 * markers, and nothing is recorded until they are fixed and `record` runs.
 */
const update = async (
	cwd: string,
	ref: string,
	names: ReadonlyArray<string>,
	registry: string | undefined,
	source: string | undefined,
	dryRun: boolean,
) => {
	const read = source === undefined ? fromGitHub() : fromCheckout(resolve(source))
	const items = dependencyClosure(await itemsAt(ref, registry, source), names)
	const lock = readLock(cwd)
	const registries = new Map<string, ReadonlyArray<RegistryItem>>()
	const registryAt = async (oldRef: string) => {
		const found = registries.get(oldRef)
		if (found !== undefined) return found
		const loaded = await read.registry(oldRef)
		registries.set(oldRef, loaded)
		return loaded
	}
	/**
	 * What a file was at each commit it may have been installed from: the one it was adopted with, and
	 * every recorded item's that lists it. Items are updated one at a time, so a file several bring
	 * (the lock script, the license) is at whichever of their commits was updated last. A commit whose
	 * registry has no such file gives none.
	 */
	const basesOf = async (target: string, asInstalled: string): Promise<ReadonlyArray<{ readonly ref: string; readonly text: string }>> => {
		const refs = new Set<string>()
		const copied = lock.adopted?.[target]?.ref
		if (copied !== undefined) refs.add(copied)
		for (const item of Object.values(lock.items)) if (Object.hasOwn(item.files, target)) refs.add(item.ref)
		const bases: Array<{ ref: string; text: string }> = []
		for (const oldRef of refs) {
			const path = (await registryAt(oldRef)).flatMap((one) => one.files).find((one) => one.target === asInstalled)?.path
			if (path !== undefined) bases.push({ ref: oldRef, text: await read.file(oldRef, path) })
		}
		return bases
	}

	const lines: Array<string> = []
	const touched: Array<string> = []
	let conflicts = 0
	for (const item of items) {
		const oldTargets = new Set(Object.keys(lock.items[item.name]?.files ?? {}))
		for (const file of item.files) {
			const target = local(file.target)
			const oursPath = join(cwd, target)
			if (!inside(cwd, resolve(oursPath))) fail(`${file.target} is outside this app. ${ref}'s registry.json doesn't name files to install here.`)
			oldTargets.delete(target)
			const theirs = await read.file(ref, file.path)
			const ours = existsSync(oursPath) ? readFileSync(oursPath, "utf8") : undefined
			if (ours !== undefined && same(ours, theirs)) continue
			if (ours === undefined) {
				if (!dryRun) write(oursPath, theirs)
				touched.push(target)
				lines.push(`installed   ${target}`)
				continue
			}
			// a file last written with markers by an update: merging it again would nest them
			if (/^<<<<<<< yours\r?$/mu.test(ours)) fail(`${target} still carries the markers an update left in it. Fix them, then run record.`)
			const bases = await basesOf(target, file.target)
			// not edited since it was installed from one of them: that is where it came from
			if (bases.some((one) => same(one.text, ours))) {
				if (!dryRun) write(oursPath, theirs)
				touched.push(target)
				lines.push(`updated     ${target}`)
				continue
			}
			if (bases.some((one) => same(one.text, theirs))) {
				touched.push(target)
				lines.push(`kept        ${target}  (your edit, upstream unchanged)`)
				continue
			}
			if (bases.length === 0) {
				const copied = lock.adopted?.[target]?.ref
				lines.push(`untracked   ${target}  (${copied === undefined ? "no commit is recorded for it" : `recorded as copied from ${copied}, which has no such file`}: left as it is. ` +
					`If it came from ${REPOSITORY}, run: node scripts/uicontext-lock.ts adopt <its commit> ${target})`)
				continue
			}
			// edited here and changed upstream: merged against each commit it may have come from, and
			// the merge that conflicts least is the one written (a dry run merges the same, and writes none)
			const merged = bases.map((one) => mergeFile(ours, one.text, theirs, one.ref, ref)).reduce((best, one) => (one.conflicts < best.conflicts ? one : best))
			touched.push(target)
			if (merged.conflicts > 0) {
				conflicts += 1
				lines.push(`conflict    ${target}  (${merged.conflicts} ${merged.conflicts === 1 ? "hunk carries" : "hunks carry"} markers)`)
			} else {
				lines.push(`merged      ${target}`)
			}
			if (!dryRun) write(oursPath, merged.text)
		}
		for (const gone of oldTargets) lines.push(`gone        ${gone}  (not in ${item.name} at ${ref}: left as it is)`)
	}
	if (lines.length === 0) {
		console.log(`Every file of ${names.join(", ")} is as it is at ${ref}.`)
		return
	}
	for (const line of lines.sort((a, b) => a.localeCompare(b))) console.log(line)
	if (dryRun) {
		// a dry run ends as the update would: a conflict is said, and failed, before anything is written
		console.log("Dry run: nothing written.")
		if (conflicts > 0) process.exit(1)
		return
	}
	if (conflicts > 0) {
		const again = `node scripts/uicontext-lock.ts record ${ref} ${names.join(" ")}${registry === undefined ? "" : ` --registry ${registry}`}${source === undefined ? "" : ` --source ${source}`}`
		console.error(`\n${conflicts} ${conflicts === 1 ? "file came" : "files came"} out with conflict markers. Fix them, then record:\n  ${again}`)
		process.exit(1)
	}
	writeRecord(cwd, lock, ref, items, touched)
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

const flags = new Set(["--registry", "--source"])
const [command, ...rest] = process.argv.slice(2)
const value = (name: string): string | undefined => {
	const at = rest.indexOf(name)
	return at === -1 ? undefined : rest[at + 1]
}
const registry = value("--registry")
const source = value("--source")
const dryRun = rest.includes("--dry-run")
const args = rest.filter((arg, index) => arg !== "--dry-run" && !flags.has(arg) && !flags.has(rest[index - 1] ?? ""))
const cwd = process.cwd()

if (command === "record") {
	const [ref, ...names] = args
	if (names.length === 0) fail(usage)
	await record(cwd, ref ?? fail(usage), names, registry, source)
} else if (command === "update") {
	const [ref, ...names] = args
	if (names.length === 0) fail(usage)
	await update(cwd, ref ?? fail(usage), names, registry, source, dryRun)
} else if (command === "adopt") {
	const [ref, ...paths] = args
	adopt(cwd, ref ?? fail(usage), paths)
} else if (command === "status") {
	status(cwd)
} else {
	fail(usage)
}
