import { parse } from "@babel/parser"
import { traverseFast } from "@babel/types"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { posix } from "node:path"
import { blocks } from "./blocks.ts"
import { catalog, renamed } from "./catalog.ts"
import { blockNative, hostFolders, hostTitles, multiHost, nativeOnly } from "./hosts.ts"
import { starters } from "./starters.ts"
import { exampleMetaOf } from "../www/examples.plugin.ts"
import packageJson from "../package.json" with { type: "json" }

// Builds every registry item from its source files. An item installs its own files and the files they
// import that no other item owns; a file another item owns comes with that item, through
// registryDependencies, so two items never install the same file.

const runtimeVersions: Readonly<Record<string, string>> = packageJson.dependencies
const developmentVersions: Readonly<Record<string, string>> = packageJson.devDependencies

/** How the CLI addresses an item of this registry, here and in a dependency. */
export const itemAddress = (name: string) => `checkfu/uicontext/${name}`

/**
 * What an item installs beside its own files because using it needs it: another item by name, or a
 * file by path. A dialog without buttons has no way to answer, and a form from a schema needs inputs.
 * An example that needs more says so in its `uses`, which its Code tab shows as an install line.
 */
export const companions: Readonly<Record<string, ReadonlyArray<string>>> = {
	"agent-list": ["domain"],
	"document-blocks": ["src/EditorBlocks.ts"],
	"conversation-viewport": ["conversation"],
	dialog: ["button"],
	"file-field": ["input"],
	form: ["input"],
	// a textarea shows its controlled value through ShowText
	input: ["src/ShowText.ts"],
	"german-labels": ["locale"],
	"french-labels": ["locale"],
	"spanish-labels": ["locale"],
	"japanese-labels": ["locale"],
	"arabic-labels": ["locale"],
	"page-header": ["button"],
	popover: ["button"],
	themes: ["segmented-control"],
	// a toolbar's arrow and indent icons turn around in right-to-left text
	"toggle-group": ["src/Direction.ts"],
}

/**
 * Files the importing item installs itself rather than through the item that lists them: the tokens
 * every component reads, which an item may also list; and the scheme classes.
 */
const carried = new Set(["src/tokens.stylex.ts", "src/scheme.ts"])

/**
 * Native modules a file draws with but never imports: it names their views to Fabric directly. An
 * item with the file installs the package, unversioned, so Expo picks the build its SDK supports.
 */
const nativeModules: Readonly<Record<string, ReadonlyArray<string>>> = {
	"src/native/Icon.ts": ["react-native-svg"],
	// read and written through the RNCClipboard TurboModule
	"src/native/Clipboard.ts": ["@react-native-clipboard/clipboard"],
	// printed through Expo's module host as ExpoPrint
	"src/native/canvas/Pdf.ts": ["expo-print"],
	// plays in place through react-native-video's RCTVideo view
	"src/native/Video.ts": ["react-native-video"],
	// the reader's camera, live, through expo-camera's view and its module in Expo's host
	"src/native/Camera.ts": ["expo-camera"],
}

/**
 * Development packages a file needs without importing them: the Vitest config, for the tests that
 * scripts/uicontext-tests.ts brings into an app beside it. An item with the file installs the
 * package, at the version this repository develops with.
 */
const developmentModules: Readonly<Record<string, ReadonlyArray<string>>> = {
	"registry/app-setup/vitest.config.ts": ["@effect/vitest"],
}

/** Files every item installs: `only()`, which handles some of any piece's events, and the locale every piece reads. */
const everywhere = ["src/Emit.ts", "src/Locale.ts", "src/locale/key.ts"]

type Imports = { readonly local: readonly string[]; readonly packages: readonly string[] }
const modules = new Map<string, Imports>()

export const getImports = (file: string): Imports => {
	const cached = modules.get(file)
	if (cached) return cached
	// configuration and stylesheets import nothing the registry needs to follow
	if (!/\.[cm]?ts$/u.test(file)) return { local: [], packages: [] }
	const source = readFileSync(file, "utf8")
	const ast = parse(source, {
		sourceType: "module",
		sourceFilename: file,
		plugins: ["typescript"],
		createImportExpressions: true,
	})
	const specifiers = new Set<string>()
	traverseFast(ast.program, (node) => {
		if (node.type === "ImportDeclaration" || node.type === "ExportAllDeclaration" || node.type === "ExportNamedDeclaration") {
			if (node.source) specifiers.add(node.source.value)
		}
		if (node.type === "TSImportType") specifiers.add(node.argument.value)
		if (node.type === "ImportExpression") {
			if (node.source.type !== "StringLiteral") throw new Error(`Use a literal module specifier for dynamic imports in ${file}.`)
			specifiers.add(node.source.value)
		}
	})
	for (const reference of source.matchAll(/^\s*\/\/\/\s*<reference\s+types="([^"]+)"/gmu)) {
		if (reference[1]) specifiers.add(reference[1])
	}
	const imports = {
		local: [...specifiers].filter((name) => name.startsWith(".")).map((name) => posix.join(posix.dirname(file), name)),
		packages: [...specifiers].filter((name) => !name.startsWith(".") && !name.startsWith("node:")).map((name) =>
			name.split("/").slice(0, name.startsWith("@") ? 2 : 1).join("/"),
		),
	}
	modules.set(file, imports)
	return imports
}

const publishedRoot = "~/src/ui/uicontext"
// App setup files go where the app's tools look for them. Every other file installs under
// publishedRoot. `~/` is the directory that holds the app's components.json (the --cwd package in a
// monorepo), so these paths don't depend on its aliases.
const appTargets: Readonly<Record<string, string>> = {
	"registry/app-setup/vite.config.ts": "~/vite.config.ts",
	"registry/app-setup/vitest.config.ts": "~/vitest.config.ts",
	"registry/app-setup/tsconfig.uicontext.json": "~/tsconfig.uicontext.json",
	"registry/app-setup/base.css": "~/src/base.css",
	"registry/app-setup/uicontext-lock.ts": "~/scripts/uicontext-lock.ts",
	"registry/app-setup/uicontext-tests.ts": "~/scripts/uicontext-tests.ts",
	// the one file that says what the installed folder is: the app setup brings it, and no later install replaces it
	"registry/app-setup/README.md": "~/src/ui/uicontext/README.md",
	"registry/native-setup/index.js": "~/index.js",
	"registry/native-setup/metro.config.mjs": "~/metro.config.mjs",
	"registry/native-setup/tsconfig.uicontext.json": "~/tsconfig.uicontext.json",
	"registry/native-setup/pointer-events.cjs": "~/plugins/pointer-events.cjs",
}
const targetFor = (file: string) =>
	appTargets[file] ??
	`${publishedRoot}/${file.startsWith("src/") ? `components/${file.slice(4)}` : file.replace(/^registry\//u, "")}`

export interface RegistryItem {
	readonly name: string
	readonly type: string
	readonly title: string
	readonly description: string
	readonly dependencies?: ReadonlyArray<string>
	readonly devDependencies?: ReadonlyArray<string>
	readonly registryDependencies?: ReadonlyArray<string>
	readonly files: ReadonlyArray<{ readonly path: string; readonly type: string; readonly target: string }>
}

const catalogEntries = Object.values(catalog).flatMap((group) => Object.entries(group))

/**
 * The item that installs each file another item imports: of the catalog items that list it, the one
 * that lists the fewest files (Avatar.ts belongs to avatar, not to the items it shares with).
 */
const owners = (() => {
	const found = new Map<string, { readonly name: string; readonly size: number }>()
	for (const [name, [, , ...roots]] of catalogEntries) {
		for (const root of roots) {
			if (carried.has(root)) continue
			const current = found.get(root)
			if (current === undefined || roots.length < current.size) found.set(root, { name, size: roots.length })
		}
	}
	return new Map([...found].map(([file, { name }]) => [file, name]))
})()

/** The item that installs a file, if one does. */
export const ownerOf = (file: string) => owners.get(file)

/** An item a phone item may depend on: another phone item, a host-free core, or the Expo setup. */
const phoneSafe = (name: string) => name.endsWith("-native") || name.endsWith("-core") || name === "native-setup"

const makeItem = (
	name: string,
	title: string,
	description: string,
	roots: readonly string[],
	options: { readonly standalone?: boolean; readonly extra?: ReadonlyArray<string>; readonly native?: boolean; readonly packages?: ReadonlyArray<string> } = {},
): RegistryItem => {
	const paths = new Set<string>()
	const packages = new Set<string>()
	const needs = new Set<string>(options.extra ?? [])
	const own = new Set(roots)
	const collect = (path: string) => {
		if (paths.has(path)) return
		if (!/^(src|registry)\//u.test(path)) throw new Error(`Registry item ${name} imports ${path} from outside the source tree.`)
		const found = options.standalone || own.has(path) ? undefined : owners.get(path)
		// a phone item takes a shared file itself rather than the web item that owns it, which would
		// bring the browser's styles and DOM along
		const owner = options.native === true && found !== undefined && !phoneSafe(found) ? undefined : found
		if (owner !== undefined && owner !== name) {
			needs.add(owner)
			return
		}
		paths.add(path)
		const imports = getImports(path)
		imports.local.forEach(collect)
		imports.packages.forEach((dependency) => packages.add(dependency))
	}
	roots.forEach(collect)
	const modulesUsed = [...paths].flatMap((path) => nativeModules[path] ?? [])
	const developedWith = [...new Set([...paths].flatMap((path) => developmentModules[path] ?? []))]
	paths.add("LICENSE")
	// the lock script comes with every item too, as the license does: an app that installs one piece
	// and never the app setup can still record where the piece came from
	paths.add("registry/app-setup/uicontext-lock.ts")
	const files = [...paths].sort().map((path) => ({ path, type: "registry:file", target: targetFor(path) }))
	if (new Set(files.map(({ target }) => target.toLowerCase())).size !== files.length) {
		throw new Error(`Registry item ${name} has overlapping install paths.`)
	}
	// packages the item needs that no file imports, such as a build tool its config loads: saved as
	// dependencies, since an Expo app's CLI installs through `expo install`, which takes no -D
	const dependencies: string[] = [...(options.packages ?? []).map((dependency) => `${dependency}@${runtimeVersions[dependency] ?? developmentVersions[dependency]}`), ...new Set(modulesUsed)]
	const devDependencies: string[] = []
	for (const dependency of [...new Set([...packages, ...developedWith])].sort()) {
		const runtime = runtimeVersions[dependency]
		const development = developmentVersions[dependency]
		if (runtime) dependencies.push(`${dependency}@${runtime}`)
		else if (development) devDependencies.push(`${dependency}@${development}`)
		else throw new Error(`Registry item ${name} uses unlisted package ${dependency}.`)
	}
	needs.delete(name)
	return {
		name,
		type: "registry:item",
		title,
		description,
		...(dependencies.length ? { dependencies: dependencies.sort() } : {}),
		...(devDependencies.length ? { devDependencies } : {}),
		...(needs.size ? { registryDependencies: [...needs].sort().map(itemAddress) } : {}),
		files,
	}
}

const sourceFilesIn = (root: string) => readdirSync(root, { recursive: true, withFileTypes: true })
	.filter((file) => file.isFile() && file.name.endsWith(".ts"))
	.map((file) => posix.join(file.parentPath, file.name))
	.sort()

export const buildItems = (): ReadonlyArray<RegistryItem> => {
	const sourceFiles = sourceFilesIn("src")
		.filter((path) => !path.startsWith("src/blocks/") && !path.startsWith("src/templates/") && !hostFolders.some((folder) => path.startsWith(folder)))
		.sort()
	const items = catalogEntries.map(([name, [title, description, ...roots]]) => {
		const extra = companions[name] ?? []
		const files = extra.filter((entry) => entry.includes("/"))
		return makeItem(name, title, description, [...roots, ...files, ...everywhere], { extra: extra.filter((entry) => !entry.includes("/")) })
	})
	// An old install name installs what its new name does, so links and scripts written before a rename work.
	for (const [old, now] of Object.entries(renamed)) {
		const entry = catalogEntries.find(([name]) => name === now)?.[1]
		const block = Object.hasOwn(blocks, now) ? blocks[now as keyof typeof blocks] : undefined
		if (entry !== undefined) {
			const [title, description] = entry
			items.push(makeItem(old, title, `${description} Renamed to ${now}.`, [], { extra: [now] }))
		} else if (block !== undefined) {
			items.push(makeItem(old, block.title, `${block.description} Renamed to ${now}.`, [], { extra: [now] }))
		} else {
			throw new Error(`renamed.${old} points at ${now}, which isn't in the catalog or the blocks.`)
		}
	}
	// The domain's schemas (actors, records, messages, run status, outcomes, permissions, time). Every
	// item that imports one installs the file with it; this item installs them all on their own.
	const domainFiles = sourceFiles.filter((path) => path.startsWith("src/domain/"))
	items.push(makeItem("domain", "Domain", "The shared schemas every piece speaks: actors, records, messages, run status, outcomes, permissions and time.", domainFiles, { standalone: true }))
	items.push(makeItem("all", "Full UI Kit", "Every UiContext component, theme, and helper.", sourceFiles, { standalone: true }))
	// A piece that runs beyond the browser installs its core alone, or with one host's view (scripts/hosts.ts).
	for (const [name, { title, core, views }] of Object.entries(multiHost)) {
		if (core !== undefined) {
			items.push(makeItem(`${name}-core`, `${title} core`, `The ${title.toLowerCase()}'s Model, messages and update, with no host: write a view for any host.`, [core]))
		}
		for (const [host, files] of Object.entries(views)) {
			const where = hostTitles[host as keyof typeof hostTitles]
			const what = core === undefined ? `the ${where} view, in the browser's options and tokens` : `its core and a ${where} view`
			const on = host === "native" ? "for Effect UI Native" : "in the terminal"
			items.push(makeItem(`${name}-${host}`, `${title} ${on}`, `The ${title.toLowerCase()} ${on}: ${what}.`, [...(core === undefined ? [] : [core]), ...files], { native: host === "native" }))
		}
	}
	for (const [name, { title, description, views }] of Object.entries(nativeOnly)) items.push(makeItem(`${name}-native`, title, description, views, { native: true }))
	for (const [name, { views }] of Object.entries(blockNative)) {
		const block = blocks[name as keyof typeof blocks]
		items.push(makeItem(`${name}-native`, `${block.title} for Effect UI Native`, block.description, views, { native: true }))
	}
	// An Expo app's start: Metro set up for Effect UI, an entry that mounts without React, and a first
	// screen in the theme. The app's own Expo template brings expo, react and react-native; a release
	// build pre-bundles with Vite, which Metro's config loads.
	items.push(makeItem("native-setup", "Native Setup", "Metro set up for Effect UI in an Expo app, an entry that mounts without React, and a first screen in the theme.", [
		"registry/native-setup/index.js",
		"registry/native-setup/metro.config.mjs",
		"registry/native-setup/tsconfig.uicontext.json",
		"registry/native-setup/pointer-events.cjs",
		"src/native/polyfills.ts",
		"src/native/Starter.ts",
	], { packages: ["vite"] }))
	// Blocks and templates are items too: the CLI asks for a components.json (and then Tailwind) before
	// it adds a registry:block, which an app set up from the installation guide doesn't have.
	items.push(...Object.entries(blocks).map(([name, { title, description, source }]) =>
		makeItem(name, title, description, [source]),
	))
	// A template installs every file in its folder (pages, services, the browser entry), and what they
	// import, but not template.ts, which registers it with this site.
	// Its phone screens, in `native/`, are their own item, `<name>-native`: the screens and what they
	// import (the same domain, queries, services and routes), with no browser pages.
	const templateFiles = (dir: string) => sourceFilesIn(`src/templates/${dir}`).filter((path) => path !== `src/templates/${dir}/template.ts` && !path.startsWith(`src/templates/${dir}/native/`))
	items.push(...Object.entries(starters).map(([name, { title, description, dir }]) =>
		makeItem(name, title, description, templateFiles(dir)),
	))
	for (const [name, { title, dir }] of Object.entries(starters)) {
		if (!existsSync(`src/templates/${dir}/native`)) continue
		items.push(makeItem(`${name}-native`, `${title} for Effect UI Native`, `The ${title.toLowerCase()} template for Effect UI Native: its screens on a native stack, over the same domain, queries and services.`, sourceFilesIn(`src/templates/${dir}/native`), { standalone: true }))
	}
	const names = items.map((item) => item.name)
	if (new Set(names).size !== names.length) throw new Error("Registry item names must be unique.")
	for (const item of items) {
		for (const dependency of item.registryDependencies ?? []) {
			if (!names.includes(dependency.slice(itemAddress("").length))) throw new Error(`${item.name} depends on ${dependency}, which isn't an item.`)
		}
	}
	return items
}

/** Every item an install of `name` brings: the item and its registryDependencies, through cycles. */
export const installed = (items: ReadonlyArray<RegistryItem>, name: string): ReadonlyArray<RegistryItem> => {
	const byName = new Map(items.map((item) => [item.name, item]))
	const seen = new Map<string, RegistryItem>()
	const visit = (next: string) => {
		const item = byName.get(next)
		if (item === undefined || seen.has(next)) return
		seen.set(next, item)
		for (const dependency of item.registryDependencies ?? []) visit(dependency.slice(itemAddress("").length))
	}
	visit(name)
	return [...seen.values()]
}

const examplesRoot = "www/src/examples"

/** The items an example names in its `uses`, which install beside its own item. */
export const usesOf = (file: string): ReadonlyArray<string> =>
	exampleMetaOf(readFileSync(file, "utf8"), file).example?.uses?.split(" ").filter(Boolean) ?? []

/**
 * What an install of each item leaves out: a file or package that the item's files, or the examples
 * on its docs page, import but the install doesn't bring.
 */
export const missingImports = (items: ReadonlyArray<RegistryItem>): ReadonlyArray<string> => {
	const problems: string[] = []
	const names = new Set(items.map((item) => item.name))
	const check = (name: string, label: string, starts: ReadonlyArray<string>, uses: ReadonlyArray<string> = []) => {
		for (const use of uses) if (!names.has(use)) problems.push(`${label} uses ${use}, which isn't an item.`)
		const brought = [name, ...uses].flatMap((each) => installed(items, each))
		const files = new Set(brought.flatMap((item) => item.files.map((file) => file.path)))
		const packages = new Set(brought.flatMap((item) => [...item.dependencies ?? [], ...item.devDependencies ?? []])
			.map((dependency) => dependency.slice(0, dependency.indexOf("@", 1))))
		const seen = new Set<string>()
		const visit = (file: string) => {
			if (seen.has(file)) return
			seen.add(file)
			const imports = getImports(file)
			for (const dependency of imports.packages) {
				if (!packages.has(dependency)) problems.push(`${label} imports ${dependency}, which ${name} doesn't install.`)
			}
			for (const local of imports.local) {
				// an example's own data files are shown beside it and copied with it
				if (local.startsWith(`${examplesRoot}/`)) visit(local)
				else if (!files.has(local)) problems.push(`${label} imports ${local}, which ${name} doesn't install.`)
			}
		}
		starts.forEach(visit)
	}
	for (const item of items) {
		const own = item.files.map((file) => file.path).filter((path) => /\.[cm]?ts$/u.test(path))
		check(item.name, `${item.name}'s files`, own)
		const dir = `${examplesRoot}/${item.name}`
		if (!existsSync(dir)) continue
		for (const file of readdirSync(dir).filter((file) => file.endsWith(".ts") && !file.endsWith(".still.ts")).sort()) {
			check(item.name, `examples/${item.name}/${file}`, [`${dir}/${file}`], usesOf(`${dir}/${file}`))
		}
	}
	return [...new Set(problems)]
}
