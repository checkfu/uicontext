import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"

// Typechecks what a branch changed and the files that import it directly: a web piece's options
// and the native parity test that compares them, a core and the native screens built on it.
// A few hundred files instead of the whole project, so it fits on a busy machine; CI still runs all.
// `bun run typecheck:near` compares against origin/main; pass a ref or files to choose.

const git = (...args: Array<string>) => execFileSync("git", args, { encoding: "utf8" }).split("\n").filter(Boolean)
const isSource = (file: string) => /\.tsx?$/u.test(file) && !file.endsWith(".d.ts") && existsSync(file)

const args = process.argv.slice(2)
const files = args.some((arg) => existsSync(arg))
	? args
	: [...git("diff", "--name-only", `${args[0] ?? "origin/main"}...HEAD`), ...git("diff", "--name-only", "HEAD"), ...git("ls-files", "--others", "--exclude-standard")]
const changed = new Set(files.filter(isSource).map((file) => resolve(file)))
if (changed.size === 0) {
	console.log("No changed TypeScript files.")
	process.exit(0)
}

const roots = ["src", "test", "www/src", "scripts", "registry", "packages", "examples"]
const all = roots.flatMap((root) =>
	existsSync(root)
		? readdirSync(root, { recursive: true, encoding: "utf8" })
				.map((file) => join(root, file))
				.filter((file) => isSource(file) && !file.includes("node_modules") && !file.includes("/dist/"))
		: [],
)
const specifier = /(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/gu
const importers = all.filter((file) => {
	for (const [, path] of readFileSync(file, "utf8").matchAll(specifier)) {
		if (path !== undefined && changed.has(resolve(dirname(file), path))) return true
	}
	return false
})

const include = [...new Set([...changed, ...importers.map((file) => resolve(file))])]
const dir = "node_modules/.cache/typecheck-near"
mkdirSync(dir, { recursive: true })
writeFileSync(
	join(dir, "tsconfig.json"),
	JSON.stringify({
		extends: relative(dir, "tsconfig.json"),
		compilerOptions: { incremental: false },
		include: include.map((file) => relative(resolve(dir), file)),
	}),
)
console.log(`Typechecking ${changed.size} changed and ${include.length - changed.size} importing files.`)
const { status } = spawnSync("node_modules/.bin/tsc", ["--noEmit", "--singleThreaded", "-p", join(dir, "tsconfig.json")], { stdio: "inherit" })
process.exit(status ?? 1)
