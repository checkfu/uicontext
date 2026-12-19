import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { add, linesOf } from "../registry/app-setup/uicontext-tests.ts"

// What scripts/uicontext-tests.ts brings into an app, on a small kit repository and an app that
// installed part of it: which of an item's tests ship, how their imports are rewritten, and what is
// left out and why.

const roots: string[] = []
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})
const folder = (files: Record<string, string>) => {
	const root = mkdtempSync(join(tmpdir(), "shipped-tests-"))
	roots.push(root)
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(join(root, path, ".."), { recursive: true })
		writeFileSync(join(root, path), text)
	}
	return root
}

const harness = 'import { Effect } from "effect"\nexport const run = (effect: Effect.Effect<void>) => Effect.runPromise(effect)\n'
const kit: Record<string, string> = {
	"registry.json": JSON.stringify({ items: [
		{
			name: "alpha",
			files: [
				{ path: "LICENSE", target: "~/src/ui/uicontext/LICENSE" },
				{ path: "src/Alpha.ts", target: "~/src/ui/uicontext/components/Alpha.ts" },
				{ path: "src/Shared.ts", target: "~/src/ui/uicontext/components/Shared.ts" },
			],
		},
		{ name: "beta", registryDependencies: ["checkfu/uicontext/alpha"], files: [{ path: "src/Beta.ts", target: "~/src/ui/uicontext/components/Beta.ts" }] },
		{ name: "gamma", files: [{ path: "src/Gamma.ts", target: "~/src/ui/uicontext/components/Gamma.ts" }] },
		// an old install name: no source of its own
		{ name: "old", registryDependencies: ["https://uicontext.com/r/beta.json"], files: [{ path: "LICENSE", target: "~/src/ui/uicontext/LICENSE" }] },
	] }),
	"scripts/helpers.ts": "export const helper = 1\n",
	"test/kit-harness.ts": harness,
	"test/alpha.test.ts": [
		'import { describe, it } from "vitest"',
		"import { Alpha, alphaValue,",
		"\ttype AlphaProps,",
		'} from "../src/Alpha.ts"',
		'import { shared } from "../src/Shared.ts"',
		'import { run } from "./kit-harness.ts"',
		'import "./kit-harness.ts"',
		"",
	].join("\n"),
	"test/alpha-dynamic.test.ts": 'import { shared } from "../src/Shared.ts"\nconst load = () => import("../src/Alpha.ts")\n',
	// a string that looks like an import is left as it is
	"test/alpha-strings.test.ts": 'import { Alpha } from "../src/Alpha.ts"\nconst shown = \'import("../src/Alpha.ts")\'\nconst said = "import(\\"../src/Shared.ts")"\n',
	// a file of the repository no install brings
	"test/alpha-repository.test.ts": 'import { Alpha } from "../src/Alpha.ts"\nimport { helper } from "../scripts/helpers.ts"\n',
	// a piece this app hasn't installed
	"test/alpha-gone.test.ts": 'import { Alpha } from "../src/Alpha.ts"\nimport { Gamma } from "../src/Gamma.ts"\n',
	// a Native piece, which the app setup's Vitest config can't compile
	"test/alpha-native.test.ts": 'import { Alpha } from "../src/Alpha.ts"\nimport { AlphaScreen } from "../src/native/Alpha.ts"\n',
	// the repository itself, read from the test's own location
	"test/alpha-source.test.ts": 'import { Alpha } from "../src/Alpha.ts"\nimport { readFileSync } from "node:fs"\nconst source = readFileSync(new URL("../src/Alpha.ts", import.meta.url), "utf8")\n',
	"test/beta.test.ts": 'import { Beta } from "../src/Beta.ts"\nimport { readFileSync } from "node:fs"\n',
	// a package this app hasn't installed
	"test/beta-package.test.ts": 'import { Beta } from "../src/Beta.ts"\nimport { leftOut } from "@scope/left-out"\n',
	// these need the repository's own harnesses
	"test/browser/alpha.test.ts": 'import { Alpha } from "../../src/Alpha.ts"\n',
	"test/hosts/alpha.test.ts": 'import { Alpha } from "../../src/Alpha.ts"\n',
	"test/templates/alpha.test.ts": 'import { Alpha } from "../../src/Alpha.ts"\n',
	"registry/app-setup/vitest.config.ts": 'import { mergeConfig } from "vitest/config"\nexport default mergeConfig({}, { test: { include: ["test/**/*.test.ts"] } })\n',
	"package.json": JSON.stringify({ devDependencies: { vitest: "5.1.1", "@effect/vitest": "4.2.1" } }),
}
/** An app that installed alpha, and beta beside it: alpha's and beta's files are there, gamma's are not. */
const installed: Record<string, string> = {
	"src/ui/uicontext/components/Alpha.ts": "export const Alpha = 1\n",
	"src/ui/uicontext/components/Shared.ts": "export const shared = 1\n",
	"src/ui/uicontext/components/Beta.ts": "export const Beta = 1\n",
	"node_modules/vitest/package.json": "{}\n",
	"node_modules/effect/package.json": "{}\n",
}

const git = (repository: string, ...args: ReadonlyArray<string>) => {
	const run = spawnSync("git", ["-C", repository, "-c", "user.email=kit@example", "-c", "user.name=kit", ...args], { encoding: "utf8" })
	if (run.status !== 0) throw new Error(run.stderr)
	return run.stdout.trim()
}
/** The kit repository, with its files in one commit that the app's lock records alpha and old at. */
const setup = () => {
	const repository = folder(kit)
	git(repository, "init", "-q")
	git(repository, "add", "-A")
	git(repository, "commit", "-qm", "kit")
	const commit = git(repository, "rev-parse", "HEAD")
	const lock = JSON.stringify({ registry: "checkfu/uicontext", items: { alpha: { ref: commit, files: {} }, old: { ref: commit, files: {} } } })
	const app = folder({ "uicontext.lock.json": lock, ...installed })
	const shipped = (names: ReadonlyArray<string>, options: { readonly commit?: string; readonly overwrite?: boolean } = {}) =>
		add({ cwd: app, names, commit: options.commit, source: repository, overwrite: options.overwrite === true })
	return { repository, app, commit, shipped }
}
const inApp = (app: string, path: string) => readFileSync(join(app, "test/uicontext", path), "utf8")

describe("the kit's tests in an app", () => {
	it("brings an item's tests with the harness, their imports pointing at the installed copy", async () => {
		const { app, commit, shipped } = setup()
		const report = await shipped(["alpha"])
		expect(report.commits).toEqual([{ item: "alpha", ref: commit }])
		expect([...report.written].sort()).toEqual([
			"test/uicontext/alpha-dynamic.test.ts",
			"test/uicontext/alpha-strings.test.ts",
			"test/uicontext/alpha.test.ts",
			"test/uicontext/kit-harness.ts",
			"vitest.config.ts",
		])
		// the tests run with the app's Vite config: the kit's own Vitest config is written beside it, as it is
		expect(readFileSync(join(app, "vitest.config.ts"), "utf8")).toBe(kit["registry/app-setup/vitest.config.ts"])
		expect(report.versions).toEqual({})
		expect([...readdirSync(join(app, "test/uicontext"))].sort()).toEqual([
			"alpha-dynamic.test.ts",
			"alpha-strings.test.ts",
			"alpha.test.ts",
			"kit-harness.ts",
		])
		expect(inApp(app, "alpha.test.ts")).toBe([
			'import { describe, it } from "vitest"',
			"import { Alpha, alphaValue,",
			"\ttype AlphaProps,",
			'} from "../../src/ui/uicontext/components/Alpha.ts"',
			'import { shared } from "../../src/ui/uicontext/components/Shared.ts"',
			'import { run } from "./kit-harness.ts"',
			'import "./kit-harness.ts"',
			"",
		].join("\n"))
		expect(inApp(app, "alpha-dynamic.test.ts")).toBe('import { shared } from "../../src/ui/uicontext/components/Shared.ts"\nconst load = () => import("../../src/ui/uicontext/components/Alpha.ts")\n')
		// a line that only looks like an import is left as it is
		expect(inApp(app, "alpha-strings.test.ts")).toBe('import { Alpha } from "../../src/ui/uicontext/components/Alpha.ts"\nconst shown = \'import("../src/Alpha.ts")\'\nconst said = "import(\\"../src/Shared.ts")"\n')
		expect(inApp(app, "kit-harness.ts")).toBe(harness)
		// beta's tests are not alpha's
		expect(report.kept).toEqual([])
	})

	it("leaves out a test that needs what this app lacks, saying what", async () => {
		const { shipped } = setup()
		const report = await shipped(["alpha"])
		expect(report.skipped).toEqual([
			{ path: "test/alpha-gone.test.ts", needs: ["src/Gamma.ts, which this app hasn't installed: the gamma item brings it"] },
			{ path: "test/alpha-native.test.ts", needs: ["src/native/Alpha.ts, a Native piece, which the app setup's Vitest config can't compile"] },
			{ path: "test/alpha-repository.test.ts", needs: ["../scripts/helpers.ts, which only the kit's repository has"] },
			{ path: "test/alpha-source.test.ts", needs: ["the kit's repository, which it reads"] },
		])
		expect(linesOf(report)).toEqual([
			expect.stringMatching(/^alpha at [0-9a-f]{40}$/u),
			"copied     test/uicontext/alpha-dynamic.test.ts",
			"copied     test/uicontext/alpha-strings.test.ts",
			"copied     test/uicontext/alpha.test.ts",
			"copied     test/uicontext/kit-harness.ts",
			"copied     vitest.config.ts",
			"skipped    test/alpha-gone.test.ts  (needs src/Gamma.ts, which this app hasn't installed: the gamma item brings it)",
			"skipped    test/alpha-native.test.ts  (needs src/native/Alpha.ts, a Native piece, which the app setup's Vitest config can't compile)",
			"skipped    test/alpha-repository.test.ts  (needs ../scripts/helpers.ts, which only the kit's repository has)",
			"skipped    test/alpha-source.test.ts  (needs the kit's repository, which it reads)",
		])
	})

	it("brings the tests of the items an item installs with", async () => {
		const { app, shipped } = setup()
		// old has no source of its own: it installs beta, which installs alpha
		const report = await shipped(["old"])
		expect([...report.written].sort()).toContain("test/uicontext/beta.test.ts")
		expect(inApp(app, "beta.test.ts")).toBe('import { Beta } from "../../src/ui/uicontext/components/Beta.ts"\nimport { readFileSync } from "node:fs"\n')
		expect(report.skipped).toContainEqual({
			path: "test/beta-package.test.ts",
			needs: ["the package @scope/left-out, which this app hasn't installed"],
		})
		// a package the kit doesn't list is named at `latest`
		expect(report.versions).toEqual({ "@scope/left-out": "latest" })
	})

	it("names what a test lacks at the version the kit develops with", async () => {
		const { repository, commit } = setup()
		// an app without Vitest: a test that imports it is left out, and the install line names it
		const lock = JSON.stringify({ items: { alpha: { ref: commit, files: {} } } })
		const app = folder({
			"uicontext.lock.json": lock,
			"src/ui/uicontext/components/Alpha.ts": "export const Alpha = 1\n",
			"src/ui/uicontext/components/Shared.ts": "export const shared = 1\n",
			"node_modules/effect/package.json": "{}\n",
		})
		const report = await add({ cwd: app, names: ["alpha"], commit: undefined, source: repository, overwrite: false })
		expect(report.skipped).toContainEqual({ path: "test/alpha.test.ts", needs: ["the package vitest, which this app hasn't installed"] })
		expect(report.versions).toEqual({ vitest: "5.1.1" })
		expect(linesOf(report)).toContain("skipped    test/alpha.test.ts  (needs the package vitest, which this app hasn't installed)")
	})

	it("reads the tests at the commit the lock records, not the checkout's newest", async () => {
		const { repository, app, shipped } = setup()
		writeFileSync(join(repository, "test/alpha-strings.test.ts"), 'import { Alpha } from "../src/Alpha.ts"\n// a second commit\n')
		git(repository, "commit", "-qam", "second")
		await shipped(["alpha"])
		expect(inApp(app, "alpha-strings.test.ts")).not.toContain("second commit")
	})

	it("takes --commit for an item the lock has nothing for, and says when there is neither", async () => {
		const { commit, shipped } = setup()
		await expect(shipped(["gamma"])).rejects.toThrow("uicontext.lock.json records no commit for gamma")
		const report = await shipped(["gamma"], { commit })
		expect(report.commits).toEqual([{ item: "gamma", ref: commit }])
		expect(report.written).toEqual([])
		// the one test of gamma imports alpha's file too, and gamma isn't installed here
		expect(report.skipped.map(({ path }) => path)).toEqual(["test/alpha-gone.test.ts"])
	})

	it("leaves a file changed here as it is, unless asked to overwrite", async () => {
		const { app, shipped } = setup()
		expect((await shipped(["alpha"])).written.length).toBe(5)
		const again = await shipped(["alpha"])
		expect(again.written).toEqual([])
		expect(again.unchanged.length).toBe(5)
		const changed = join(app, "test/uicontext/alpha.test.ts")
		writeFileSync(changed, "// changed here\n")
		const kept = await shipped(["alpha"])
		expect(kept.kept).toEqual(["test/uicontext/alpha.test.ts"])
		expect(kept.written).toEqual([])
		expect(readFileSync(changed, "utf8")).toBe("// changed here\n")
		expect((await shipped(["alpha"], { overwrite: true })).written).toEqual(["test/uicontext/alpha.test.ts"])
		expect(readFileSync(changed, "utf8")).toContain("components/Alpha.ts")
	})
})
