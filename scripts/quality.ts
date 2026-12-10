// Measures every piece for its docs page and /quality: what it weighs built, which CI checks load it,
// the keys its Keyboard table names, whether its styles hold in right-to-left text, and the tests that
// import it. CI runs this before the site build, which reads the result.
//
//   bun scripts/quality.ts                  every piece (CI)
//   bun scripts/quality.ts button board     only these pieces
//   SHARD=2/3 QUALITY_SIZES=dir bun scripts/quality.ts   builds every third piece from the second; writes only their sizes, to dir
//   QUALITY_SIZES=dir bun scripts/quality.ts             every piece, with the sizes the shards wrote (CI)
//
// Writes www/src/generated/quality.json (not committed). A run on some pieces marks the file partial,
// and CI's build refuses a partial file.
import { spawn, spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { availableParallelism } from "node:os"
import { dirname, join, posix, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"
import { allPaths } from "../www/src/pages.ts"
import { blocks } from "./blocks.ts"
import { catalog } from "./catalog.ts"
import { a11yPages, shard } from "./check-pages.ts"
import { starters } from "./starters.ts"
import { buildItems } from "./registry-items.ts"

// The pieces' records import the record views' keymaps, which call StyleX; outside a build those calls
// throw, so they get stand-ins that return what they're given.
const stylexStub = {
	create: (styles: unknown) => styles, defineVars: (vars: unknown) => vars, defineConsts: (consts: unknown) => consts,
	createTheme: () => ({}), keyframes: () => "", positionTry: () => "", viewTransitionClass: () => "",
	firstThatWorks: (...values: ReadonlyArray<unknown>) => values[0], props: () => ({}), attrs: () => ({}),
}
;(globalThis as unknown as { readonly Bun: { plugin: (plugin: unknown) => void } }).Bun.plugin({
	name: "stylex-stand-ins",
	setup: (build: { module: (name: string, load: () => unknown) => void }) => {
		build.module("@stylexjs/stylex", () => ({ loader: "object", exports: { ...stylexStub, default: stylexStub } }))
	},
})
// each piece's record (www/src/pieces/<slug>.ts), for the number of keys its Keyboard table lists
const piecesDir = new URL("../www/src/pieces/", import.meta.url)
const keyCounts = new Map(await Promise.all(readdirSync(piecesDir).filter((file) => !["all.ts", "Piece.ts", "keys.ts"].includes(file)).map(async (file) => {
	const { piece } = (await import(new URL(file, piecesDir).href)) as { readonly piece: { readonly keyboard: ReadonlyArray<unknown> } }
	return [file.slice(0, -3), piece.keyboard.length] as const
})))

export type CheckId = "a11y" | "hydration" | "touch" | "layout-shift" | "install"

export interface Size {
	/** minified JavaScript, in bytes */
	readonly js: number
	readonly jsGzip: number
	/** minified CSS StyleX compiles from it */
	readonly css: number
	readonly cssGzip: number
	/** gzipped JavaScript and CSS a page loads before it draws: the entry and its static imports, not lazy chunks */
	readonly firstLoadGzip: number
}

export interface PieceQuality {
	readonly slug: string
	readonly title: string
	readonly kind: "component" | "block" | "template"
	readonly href: string
	/** the piece and every file it installs, built as an app would; null for build configuration (App Setup) */
	readonly size: Size | null
	/** the CI checks that load the piece's page or install it */
	readonly checks: ReadonlyArray<CheckId>
	/** rows in its Keyboard table, each matched against the keys its source handles */
	readonly keys: number
	/** every file it installs is under the logical-sides lint */
	readonly rtl: boolean
	/** it reads arrow keys and swaps Left and Right in right-to-left text */
	readonly rtlArrows: boolean
	/** test cases in files that import its source, and those files */
	readonly tests: number
	readonly testFiles: ReadonlyArray<string>
	/** it has a worst-case data example or preview */
	readonly worstCase: boolean
}

export interface QualityReport {
	/** false when only some pieces were measured */
	readonly complete: boolean
	readonly commit: string
	/** the checks verify.yml runs, by id */
	readonly ci: ReadonlyArray<CheckId | "keyboard" | "rtl" | "unit" | "browser" | "lint">
	/** the whole test suite: files and test cases */
	readonly suite: { readonly unit: Count; readonly browser: Count }
	readonly pieces: ReadonlyArray<PieceQuality>
}

export interface Count { readonly files: number; readonly cases: number }

const root = fileURLToPath(new URL("..", import.meta.url))
const read = (path: string) => readFileSync(join(root, path), "utf8")
const filters = process.argv.slice(2)
const output = join(root, "www/src/generated/quality.json")

// What CI runs: a check only counts when verify.yml runs it.
const workflow = read(".github/workflows/verify.yml")
const runs = (script: string) => new RegExp(`bun run ${script}(\\s|$)`, "mu").test(workflow)
const ci = [
	...(runs("test:a11y") ? ["a11y", "hydration"] as const : []),
	...(runs("test:touch") && existsSync(join(root, "scripts/verify-touch-targets.ts")) ? ["touch"] as const : []),
	...(runs("test:layout-shift") ? ["layout-shift"] as const : []),
	...(runs("test:consumer") ? ["install"] as const : []),
	...(runs("test") ? ["keyboard", "unit"] as const : []),
	...(runs("lint") ? ["rtl", "lint"] as const : []),
	...(/bun run test:browser/u.test(workflow) ? ["browser"] as const : []),
]
const inCi = (id: (typeof ci)[number]) => (ci as ReadonlyArray<string>).includes(id)

// The pages and items each browser check covers.
const a11y = new Set(a11yPages(allPaths))
const touched = new Set(allPaths.filter((path) => /^\/docs\/components\/[^/]+$/u.test(path)))
const shifted = new Set([...read("scripts/verify-layout-shift.ts").matchAll(/"(\/(?:docs\/components|blocks)\/[a-z0-9-]+)"/gu)].map((m) => m[1]!))
const installed = new Set([...read("scripts/verify-consumer.ts").matchAll(/items: \[([^\]]*)\]/gu)].flatMap((m) => [...m[1]!.matchAll(/"([a-z0-9-]+)"/gu)].map((n) => n[1]!)))

type Piece = { readonly slug: string; readonly title: string; readonly kind: PieceQuality["kind"]; readonly href: string; readonly page: string; readonly roots: ReadonlyArray<string> }

const pieces: ReadonlyArray<Piece> = [
	...Object.values(catalog).flatMap((entries) => Object.entries(entries).map(([slug, [title, , ...sources]]) => ({
		slug, title, kind: "component" as const, href: `/docs/components/${slug}`, page: `/docs/components/${slug}`, roots: sources,
	}))),
	...Object.entries(blocks).map(([slug, { title, source }]) => ({
		slug, title, kind: "block" as const, href: `/blocks/${slug}`, page: `/blocks/${slug}/preview`, roots: [source],
	})),
	...Object.entries(starters).map(([slug, { title, dir }]) => ({
		slug, title, kind: "template" as const, href: `/blocks/${slug}`, page: `/blocks/${slug}/preview`, roots: [`src/templates/${dir}/App.ts`],
	})),
].filter((piece) => filters.length === 0 || filters.includes(piece.slug))
if (pieces.length === 0) throw new Error(`No piece is named ${filters.join(", ")}.`)

// the items as this checkout builds them, not the committed registry.json, which CI updates after merging
const registry = { items: buildItems() }
const filesOf = (slug: string) => (registry.items.find((item) => item.name === slug)?.files ?? []).map((file) => file.path).filter((path) => path.endsWith(".ts"))

// Tests: a test file covers a piece when it imports one of the piece's own files.
const testFiles = [
	...readdirSync(join(root, "test"), { recursive: true, encoding: "utf8" }).filter((file) => /\.(test|browser)\.ts$/u.test(file)).map((file) => posix.join("test", file)),
]
const testCase = /(?<![\w.$])(?:it|test)(?:\.(?:each|skip|only|concurrent|fails)(?=\s*[(`]))?\s*(?:\([^)]*?\)\s*)?\(\s*["'`]/gu
const tests = testFiles.map((file) => {
	const text = read(file)
	const imports = [...text.matchAll(/(?:from|import)\s*\(?\s*"(\.{1,2}\/[^"]+)"/gu)].map((m) => posix.join(posix.dirname(file), m[1]!))
	return { file, imports: new Set(imports), cases: [...text.matchAll(testCase)].length }
})
const count = (list: typeof tests): Count => ({ files: list.length, cases: list.reduce((sum, test) => sum + test.cases, 0) })
const ownFiles = (piece: Piece) =>
	piece.kind === "template" ? filesOf(piece.slug).filter((path) => path.startsWith(posix.dirname(piece.roots[0]!) + "/")) : piece.roots

const examplesDir = join(root, "www/src/examples")
const hasWorstCase = (piece: Piece) => {
	if (piece.kind === "template") return starters[piece.slug]?.preview?.fixtures?.includes("worst") === true
	const dir = join(examplesDir, piece.slug)
	return existsSync(dir) && readdirSync(dir).some((file) => file.includes("worst") || readFileSync(join(dir, file), "utf8").includes("worst-case"))
}

const arrows = /["'`]Arrow(Left|Right)["'`]/u
const aware = /\b(inlineKey|isRtl)\b/u

// Size: each piece built alone by Vite with StyleX, in its own Node process (StyleX's compiler keeps
// rules between builds in one process), several at once.
const work = join(root, "node_modules/.cache/quality")
rmSync(work, { recursive: true, force: true })
// what StyleX made of each file, shared by the builds of this run (scripts/quality.vite.ts)
const compiled = join(work, ".compiled")
mkdirSync(compiled, { recursive: true })
const vite = join(root, "node_modules/vite/bin/vite.js")
const config = join(root, "scripts/quality.vite.ts")
const sizeOf = async (piece: Piece): Promise<Size | null> => {
	const dir = join(work, piece.slug)
	mkdirSync(dir, { recursive: true })
	const entry = join(dir, "entry.ts")
	// a namespace export keeps every export, as an app that used all of it would
	writeFileSync(entry, piece.roots.map((path, i) => `export * as m${i} from ${JSON.stringify(join(root, path))}`).join("\n") + "\n")
	const out = join(dir, "out")
	const code = await new Promise<number>((done) => {
		const child = spawn("node", [vite, "build", "--config", config], { cwd: root, env: { ...process.env, QUALITY_ENTRY: entry, QUALITY_OUT: out, QUALITY_COMPILED: compiled }, stdio: ["ignore", "ignore", "pipe"] })
		let error = ""
		child.stderr.on("data", (chunk) => { error += chunk })
		child.on("close", (status) => {
			if (status !== 0) console.error(`Couldn't build ${piece.slug}:\n${error.slice(0, 2000)}`)
			done(status ?? 1)
		})
	})
	if (code !== 0) return null
	// gzip reads the chunks as one text, so their order moves the weight: order them by name without
	// the content hash, not by how the file system lists them (Linux lists by the hash)
	const unhashed = (file: string) => file.replace(/-[\w-]{8}(\.\w+)$/u, "$1")
	const files = readdirSync(out, { recursive: true, encoding: "utf8" })
		.toSorted((a, b) => unhashed(a).localeCompare(unhashed(b), "en") || a.localeCompare(b, "en"))
		.map((file) => join(out, file))
	const weigh = (chosen: ReadonlyArray<string>) => {
		const text = chosen.map((file) => readFileSync(file)).reduce((all, b) => Buffer.concat([all, b]), Buffer.alloc(0))
		return [text.length, text.length === 0 ? 0 : gzipSync(text, { level: 9 }).length] as const
	}
	const [js, jsGzip] = weigh(files.filter((file) => file.endsWith(".js")))
	const [css, cssGzip] = weigh(files.filter((file) => file.endsWith(".css")))
	// the CSS is one file, loaded up front
	const first = (JSON.parse(readFileSync(join(out, "first-load.json"), "utf8")) as ReadonlyArray<string>).map((name) => join(out, name))
	const [, firstJsGzip] = weigh(first)
	return { js, jsGzip, css, cssGzip, firstLoadGzip: firstJsGzip + cssGzip }
}

const started = performance.now()
const lanes = Number(process.env["QUALITY_LANES"] ?? Math.max(1, availableParallelism() - 1))
const sizes = new Map<string, Size | null>()
// App Setup is build configuration, not code that ships to the browser: it has no size
const shipped = (piece: Piece) => !piece.roots.every((path) => path.startsWith("registry/app-setup/"))
// CI builds the pieces in several jobs at once, each writing its share's sizes, then one job reads them all
const sizesDir = process.env["QUALITY_SIZES"]
const part = process.env["SHARD"]
if (part !== undefined && sizesDir === undefined) throw new Error("SHARD needs QUALITY_SIZES, the folder to write sizes to.")
if (sizesDir !== undefined && part === undefined) {
	for (const file of readdirSync(sizesDir).filter((name) => name.endsWith(".json"))) {
		for (const [slug, size] of Object.entries(JSON.parse(readFileSync(join(sizesDir, file), "utf8")) as Record<string, Size | null>)) sizes.set(slug, size)
	}
} else {
	const queue = [...shard(pieces.filter(shipped))]
	const total = queue.length
	let done = 0
	await Promise.all(Array.from({ length: Math.max(0, Math.min(lanes, queue.length)) }, async () => {
		for (let piece = queue.shift(); piece !== undefined; piece = queue.shift()) {
			sizes.set(piece.slug, await sizeOf(piece))
			if (++done % 25 === 0) console.log(`Built ${done} of ${total}…`)
		}
	}))
	rmSync(work, { recursive: true, force: true })
}
if (part !== undefined) {
	mkdirSync(sizesDir!, { recursive: true })
	writeFileSync(join(sizesDir!, `${part.replace("/", "-of-")}.json`), JSON.stringify(Object.fromEntries(sizes)) + "\n")
	const failed = [...sizes].filter(([, size]) => size === null).map(([slug]) => slug)
	console.log(`Built ${sizes.size} pieces (${part}) in ${((performance.now() - started) / 1000).toFixed(0)}s.`)
	if (failed.length > 0) {
		console.error(`Couldn't build ${failed.join(", ")}.`)
		process.exit(1)
	}
	process.exit(0)
}

const report: QualityReport = {
	complete: filters.length === 0,
	commit: process.env["GITHUB_SHA"] ?? spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.trim(),
	ci,
	suite: {
		unit: count(tests.filter((test) => test.file.endsWith(".test.ts"))),
		browser: count(tests.filter((test) => test.file.endsWith(".browser.ts"))),
	},
	pieces: pieces.map((piece): PieceQuality => {
		const files = filesOf(piece.slug)
		const own = new Set(ownFiles(piece))
		const covering = tests.filter((test) => [...test.imports].some((path) => own.has(path)))
		const sources = files.map((path) => read(path))
		return {
			slug: piece.slug,
			title: piece.title,
			kind: piece.kind,
			href: piece.href,
			size: sizes.get(piece.slug) ?? null,
			checks: [
				...(inCi("a11y") && a11y.has(piece.page) ? ["a11y", "hydration"] as const : []),
				...(inCi("touch") && touched.has(piece.page) ? ["touch"] as const : []),
				...(inCi("layout-shift") && (shifted.has(piece.page) || shifted.has(piece.href)) ? ["layout-shift"] as const : []),
				...(inCi("install") && installed.has(piece.slug) ? ["install"] as const : []),
			],
			keys: inCi("keyboard") && piece.kind === "component" ? keyCounts.get(piece.slug) ?? 0 : 0,
			rtl: inCi("rtl") && files.length > 0 && files.every((path) => path.startsWith("src/")),
			rtlArrows: inCi("unit") && sources.some((text) => arrows.test(text)) && sources.filter((text) => arrows.test(text)).every((text) => aware.test(text)),
			tests: covering.reduce((sum, test) => sum + test.cases, 0),
			testFiles: covering.map((test) => test.file),
			worstCase: hasWorstCase(piece),
		}
	}),
}

mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, JSON.stringify(report, null, "\t") + "\n")
const failed = report.pieces.filter((piece) => piece.size === null && pieces.some((p) => p.slug === piece.slug && shipped(p)))
console.log(`Measured ${pieces.length} pieces in ${((performance.now() - started) / 1000).toFixed(0)}s; wrote ${relative(root, output)}.`)
if (failed.length > 0) {
	console.error(`Couldn't build ${failed.map((piece) => piece.slug).join(", ")}.`)
	process.exit(1)
}

// Size budget: each piece's gzipped JS and CSS against scripts/size-budget.json, and separately what a
// template loads before it draws against `firstLoad` there, so moving code behind import() can't hide
// growth in either. A piece fails when it grows by more than 10% and more than 2 KB. Meant growth: raise
// its number in the same change.
if (report.complete) {
	const budgetFile = join(root, "scripts/size-budget.json")
	const { firstLoad, ...totals } = JSON.parse(readFileSync(budgetFile, "utf8")) as Readonly<Record<string, unknown>>
	const budget = totals as Readonly<Record<string, number>>
	const overOf = (limits: Readonly<Record<string, number>>, measure: (size: Size) => number) => report.pieces.flatMap((piece) => {
		const allowed = limits[piece.slug]
		if (piece.size === null || allowed === undefined) return []
		const now = measure(piece.size)
		return now > allowed * 1.1 && now - allowed > 2048 ? [{ slug: piece.slug, allowed, now }] : []
	})
	const over = overOf(budget, (size) => size.jsGzip + size.cssGzip)
	const overFirst = overOf((firstLoad ?? {}) as Readonly<Record<string, number>>, (size) => size.firstLoadGzip)
	for (const { slug, allowed, now } of over) console.error(`${slug} weighs ${now} bytes gzipped, over its budget of ${allowed}. If that's meant, set "${slug}": ${now} in scripts/size-budget.json.`)
	for (const { slug, allowed, now } of overFirst) console.error(`${slug} loads ${now} bytes gzipped before it draws, over its first-load budget of ${allowed}. If that's meant, set "${slug}": ${now} under "firstLoad" in scripts/size-budget.json.`)
	if (over.length > 0 || overFirst.length > 0) process.exit(1)
}
