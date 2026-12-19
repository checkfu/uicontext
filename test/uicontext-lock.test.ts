import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"

// What the installed lock script does to an app, on a small kit repository read with `--source`:
// what an update replaces, merges, keeps and refuses, and what it says about each.

const script = new URL("../registry/app-setup/uicontext-lock.ts", import.meta.url).pathname
const components = "src/ui/uicontext/components"
const LOCK = "uicontext.lock.json"

const roots: string[] = []
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})
const folder = (prefix: string) => {
	const root = mkdtempSync(join(tmpdir(), `${prefix}-`))
	roots.push(root)
	return root
}
const write = (root: string, path: string, text: string) => {
	mkdirSync(join(root, path, ".."), { recursive: true })
	writeFileSync(join(root, path), text)
}
const read = (root: string, path: string) => readFileSync(join(root, path), "utf8")

/** `target` for a kit file: where an install puts it. */
const target = (path: string) => `~/${components}/${path.replace(/^src\//u, "")}`
interface RegistryFile {
	readonly path: string
	readonly target: string
}
interface RegistryItem {
	readonly name: string
	readonly files: ReadonlyArray<RegistryFile>
}
/** One commit of the kit: what its registry lists, and what its files say. */
type Step = readonly [ReadonlyArray<RegistryItem>, Readonly<Record<string, string>>]
/** A registry.json with these items. */
const registryOf = (items: ReadonlyArray<RegistryItem>) => `${JSON.stringify({ items }, null, 2)}\n`
/** An item that installs the kit's files at their targets. */
const installs = (name: string, ...paths: ReadonlyArray<string>): RegistryItem => ({ name, files: paths.map((path) => ({ path, target: target(path) })) })

interface Commit {
	readonly sha: string
	readonly files: Readonly<Record<string, string>>
}
interface Kit {
	readonly root: string
	readonly commits: ReadonlyArray<Commit>
}
/** The registry's items at each of the kit's three commits: the shared file is alpha's and zeta's. */
const ALPHA = ["src/Plain.ts", "src/Shared.ts"]
const ZETA = ["src/Shared.ts"]
/**
 * A kit repository with a commit for each step, in order: each commit's files are written over the
 * last ones's, with its registry.json beside them.
 */
const kitOf = (steps: ReadonlyArray<Step>): Kit => {
	const root = folder("lock-kit")
	const git = (...args: ReadonlyArray<string>) => spawnSync("git", ["-c", "user.email=kit@example", "-c", "user.name=kit", ...args], { cwd: root, encoding: "utf8" })
	expect(git("init", "-q").status).toBe(0)
	const made = steps.map(([items, files]) => {
		for (const [path, text] of Object.entries(files)) write(root, path, text)
		write(root, "registry.json", registryOf(items))
		git("add", ".")
		expect(git("commit", "-qm", "a commit").status).toBe(0)
		return { sha: git("rev-parse", "HEAD").stdout.trim(), files }
	})
	return { root, commits: made }
}

/** An app with the commit's files installed where their targets say. */
const app = (commit: Commit, lineEndings = "\n") => {
	const root = folder("lock-app")
	for (const [path, text] of Object.entries(commit.files)) write(root, target(path).slice(2), text.replaceAll("\n", lineEndings))
	return root
}

const run = (cwd: string, ...args: ReadonlyArray<string>) => spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8" })
/** The lock script in the app, reading the kit from `source`. */
const lock = (cwd: string, source: Kit, ...args: ReadonlyArray<string>) => run(cwd, ...args, "--source", source.root)
const itemAt = (cwd: string, name: string) => (JSON.parse(read(cwd, LOCK)) as { items: Record<string, { ref: string; files: Record<string, string> }> }).items[name]

const PLAIN = "one\ntwo\nthree\nfour\n"
const first: Step = [[installs("alpha", ...ALPHA), installs("zeta", ...ZETA)], { "src/Plain.ts": PLAIN, "src/Shared.ts": "first\nsecond\n" }]
const second: Step = [[installs("alpha", ...ALPHA), installs("zeta", ...ZETA)], { "src/Plain.ts": PLAIN, "src/Shared.ts": "first\nsecond, by zeta\n" }]
/** upstream's third commit: the second line of Plain.ts, the first of Shared.ts, and a file in a new folder */
const third: Step = [[installs("alpha", ...ALPHA, "src/domain/New.ts"), installs("zeta", ...ZETA)], { "src/Plain.ts": "one\ntwo, upstream\nthree\nfour\n", "src/Shared.ts": "first, by alpha\nsecond, by zeta\n", "src/domain/New.ts": "export const New = 1\n" }]

/** An app with alpha and zeta installed at the first commit. */
const installedAtFirst = () => {
	const source = kitOf([first, second, third])
	const installed = app(source.commits[0]!)
	const recorded = lock(installed, source, "record", source.commits[0]!.sha, "alpha", "zeta")
	expect(recorded.status, recorded.stderr).toBe(0)
	return { installed, source }
}

describe("the lock script's update", () => {
	it("brings a new file into a folder the app doesn't have, and records it", () => {
		const { installed, source } = installedAtFirst()
		const out = lock(installed, source, "update", source.commits[2]!.sha, "alpha")
		expect(out.status, out.stdout + out.stderr).toBe(0)
		expect(read(installed, `${components}/domain/New.ts`)).toBe("export const New = 1\n")
		expect(itemAt(installed, "alpha")!.ref).toBe(source.commits[2]!.sha)
		expect(Object.keys(itemAt(installed, "alpha")!.files).toSorted()).toEqual([`${components}/Plain.ts`, `${components}/Shared.ts`, `${components}/domain/New.ts`].toSorted())
	})

	it("updates a file several items bring from whichever of them was updated last, with no conflict", () => {
		const { installed, source } = installedAtFirst()
		// zeta goes to the second commit: the shared file is the second commit's now
		const zeta = lock(installed, source, "update", source.commits[1]!.sha, "zeta")
		expect(zeta.status, zeta.stdout + zeta.stderr).toBe(0)
		// alpha goes to the third: the shared file was never alpha's first commit's again, and never edited here
		const alpha = lock(installed, source, "update", source.commits[2]!.sha, "alpha")
		expect(alpha.status, alpha.stdout + alpha.stderr).toBe(0)
		expect(alpha.stdout).toContain(`updated     ${components}/Shared.ts`)
		expect(read(installed, `${components}/Shared.ts`)).toBe("first, by alpha\nsecond, by zeta\n")
	})

	it("sees a file with Windows line endings as the one it installed, and updates it", () => {
		const source = kitOf([first, second, third])
		const installed = app(source.commits[0]!, "\r\n")
		const recorded = lock(installed, source, "record", source.commits[0]!.sha, "alpha")
		expect(recorded.status, recorded.stderr).toBe(0)
		const out = lock(installed, source, "update", source.commits[2]!.sha, "alpha")
		expect(out.status, out.stdout + out.stderr).toBe(0)
		expect(out.stdout).toContain(`updated     ${components}/Plain.ts`)
		expect(read(installed, `${components}/Plain.ts`)).toBe("one\ntwo, upstream\nthree\nfour\n")
	})

	it("merges an edit upstream left alone, and writes markers where both changed the same lines, recording nothing", () => {
		const { installed, source } = installedAtFirst()
		// your edit on the last line, which upstream leaves alone
		write(installed, `${components}/Plain.ts`, "one\ntwo\nthree\nfour, by you\n")
		const merged = lock(installed, source, "update", source.commits[2]!.sha, "alpha")
		expect(merged.status, merged.stdout + merged.stderr).toBe(0)
		expect(merged.stdout).toContain(`merged      ${components}/Plain.ts`)
		expect(read(installed, `${components}/Plain.ts`)).toBe("one\ntwo, upstream\nthree\nfour, by you\n")
		expect(itemAt(installed, "alpha")!.ref).toBe(source.commits[2]!.sha)
		// the same line on both sides: markers, and the lock stays as it was
		const { installed: other, source: otherKit } = installedAtFirst()
		write(other, `${components}/Plain.ts`, "one\ntwo, by you\nthree\nfour\n")
		const conflicted = lock(other, otherKit, "update", otherKit.commits[2]!.sha, "alpha")
		expect(conflicted.status).toBe(1)
		expect(conflicted.stdout).toContain(`conflict    ${components}/Plain.ts`)
		expect(itemAt(other, "alpha")!.ref).toBe(otherKit.commits[0]!.sha)
		// a second update would nest the markers: it refuses instead
		const again = lock(other, otherKit, "update", otherKit.commits[2]!.sha, "alpha")
		expect(again.status).toBe(1)
		expect(again.stderr).toContain("still carries the markers")
	})

	it("says in a dry run what would conflict, and writes nothing", () => {
		const { installed, source } = installedAtFirst()
		const yours = "one\ntwo, by you\nthree\nfour\n"
		write(installed, `${components}/Plain.ts`, yours)
		const before = read(installed, LOCK)
		const out = lock(installed, source, "update", source.commits[2]!.sha, "alpha", "--dry-run")
		expect(out.status).toBe(1)
		expect(out.stdout).toContain(`conflict    ${components}/Plain.ts`)
		expect(read(installed, `${components}/Plain.ts`)).toBe(yours)
		expect(read(installed, LOCK)).toBe(before)
	})

	it("refuses a record or an update that names no item", () => {
		const { installed, source } = installedAtFirst()
		const before = read(installed, LOCK)
		for (const command of ["record", "update"]) {
			const out = lock(installed, source, command, source.commits[2]!.sha)
			expect(out.status).toBe(1)
			expect(out.stderr).toContain("Usage:")
		}
		expect(read(installed, LOCK)).toBe(before)
	})

	it("refuses a file a registry sends outside the app", () => {
		const source = kitOf([first])
		const installed = app(source.commits[0]!)
		// a later commit of the same kit sends one file outside the app
		write(source.root, "registry.json", registryOf([{ name: "alpha", files: [{ path: "LICENSE", target: "~/../package.json" }] }]))
		write(source.root, "LICENSE", "MIT\n")
		const git = spawnSync("git", ["-c", "user.email=kit@example", "-c", "user.name=kit", "commit", "-qam", "outside"], { cwd: source.root, encoding: "utf8" })
		expect(git.status).toBe(0)
		const sha = spawnSync("git", ["rev-parse", "HEAD"], { cwd: source.root, encoding: "utf8" }).stdout.trim()
		const out = lock(installed, source, "update", sha, "alpha")
		expect(out.status).toBe(1)
		expect(out.stderr).toContain("outside this app")
		expect(existsSync(join(installed, "package.json"))).toBe(false)
	})
})
