// Builds the MCP server's index from the repository: every registry item with its install command,
// API reference, smallest example, the pieces it builds on and the apps built with it; the catalog's
// groups; the app templates; and the Installation guide. One JSON file, read at startup, so the
// server needs no network to answer.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { posix } from "node:path"
import type { App, ApiField, ApiPart, Category, McpIndex, Piece } from "../packages/mcp/src/types.ts"
import { exampleMetaOf } from "../www/examples.plugin.ts"
import { cutExport, displaySource, previewEntry, usageOf } from "../www/src/exampleText.ts"
import { flagshipSlugs } from "../www/src/landing/flagships.ts"
import { installation } from "../www/src/guides.ts"
import { piecesOf } from "../www/templates.plugin.ts"
import { buildApi, type ApiRow } from "./api-reference.ts"
import { blockCategories, blocks } from "./blocks.ts"
import { catalog, itemUrl, renamed, whenInstead } from "./catalog.ts"
import { componentHref } from "../www/src/components.ts"
import { multiHost, nativeOnly } from "./hosts.ts"
import { starters } from "./starters.ts"
import { buildItems } from "./registry-items.ts"

const site = "https://uicontext.com"
const registryName = "https://uicontext.com/r"
const shadcn = "shadcn@latest"
const examplesRoot = "www/src/examples"

type RegistryItem = {
	readonly name: string
	readonly type: string
	readonly title: string
	readonly description: string
	readonly dependencies?: ReadonlyArray<string>
	readonly devDependencies?: ReadonlyArray<string>
	readonly files: ReadonlyArray<{ readonly path: string; readonly target: string }>
}

const targetRoot = "src/ui/uicontext/components"
const install = (name: string) => `npx ${shadcn} add ${itemUrl(name)}`
/** `effect@4.2.0` → `effect`, `@stylexjs/stylex@0.19.2` → `@stylexjs/stylex` */
const packageName = (spec: string) => spec.replace(/^(@?[^@]+)@.*$/u, "$1")
const field = (row: ApiRow): ApiField => [row.name, row.type, row.required, row.default, row.description]
/** a prop kept only for old code: agents should write the new one */
const current = (row: ApiRow) => !/^@deprecated\b/u.test(row.description)

export const buildIndex = (): McpIndex => {
	// the items as this checkout builds them, so a change that adds or removes one reads true before CI commits registry.json
	const registry = { items: buildItems() }
	const api = buildApi()
	const groupOf = new Map<string, string>()
	const rootsOf = new Map<string, ReadonlyArray<string>>()
	for (const [group, entries] of Object.entries(catalog)) {
		for (const [slug, [, , ...roots]] of Object.entries(entries)) {
			groupOf.set(slug, group)
			rootsOf.set(slug, roots)
		}
	}

	// the apps each catalog piece appears in, from what each template's files import
	const appPieces = new Map(Object.values(starters).map((t) => [t.slug, piecesOf(t.dir).pieces]))
	const appsOf = (slug: string) => [...appPieces].filter(([, pieces]) => pieces.includes(slug)).map(([app]) => app)

	// a language's labels have no page of their own: they show the way the Locale piece does
	const sharedExample = (slug: string) => (slug.endsWith("-labels") && !existsSync(`${examplesRoot}/${slug}`) ? "locale" : slug)

	const examplesOf = (slug: string) => {
		const dir = `${examplesRoot}/${sharedExample(slug)}`
		if (!existsSync(dir)) return { example: null, examples: [] }
		const files = readdirSync(dir).filter((name) => name.endsWith(".ts") && !name.endsWith(".still.ts")).sort()
		const examples = files.flatMap((name) => {
			const meta = exampleMetaOf(readFileSync(`${dir}/${name}`, "utf8"), `${dir}/${name}`).example
			// a title alone ("Worst case") tells an agent nothing
			return meta === null || (meta.description ?? "") === "" ? [] : [{ order: meta.order ?? Number.MAX_SAFE_INTEGER, title: meta.title, description: meta.description ?? "" }]
		}).sort((a, b) => a.order - b.order).map(({ title, description }) => ({ title, description }))
		const usage = `${dir}/usage.ts`
		const example = existsSync(usage) ? { file: usage, code: displaySource(readFileSync(usage, "utf8")) } : null
		return { example, examples }
	}

	// a block shows the way its docs page does: its preview, the block wired to sample data
	const previewMap = readFileSync("www/src/Blocks.ts", "utf8")
	const blockExample = (slug: string) => {
		const entry = previewEntry(previewMap, slug)
		if (entry === undefined) return null
		const file = `www/src/${entry.file}`
		const text = readFileSync(file, "utf8")
		const cut = cutExport(text, entry.name)
		return cut === undefined ? null : { file, code: usageOf(text, cut) }
	}

	const apiOf = (slug: string): ReadonlyArray<ApiPart> =>
		(api[slug]?.entries ?? []).map((entry) => ({
			name: entry.name,
			kind: entry.kind,
			props: entry.props.filter(current).map(field),
			events: entry.events.filter(current).map(field),
			slots: entry.slots,
			agent: entry.agent.map((action) => [action.name, action.description, action.consequential] as const),
		}))

	// every token group's file, where the install puts it: a group may come with a piece it builds on
	const groupFiles = new Map<string, string>()
	for (const item of registry.items) {
		for (const file of item.files) {
			if (!file.path.endsWith(".stylex.ts") || groupFiles.has(file.path)) continue
			groupFiles.set(file.path, file.target.replace(/^~\//u, ""))
		}
	}
	const groupFile = (name: string) =>
		[...groupFiles].find(([path]) => new RegExp(`^export const ${name}\\b`, "mu").test(readFileSync(path, "utf8")))?.[1] ?? ""

	/** Its token groups, with the installed file that exports each. */
	const stylingOf = (slug: string) =>
		(api[slug]?.styling ?? []).map((group) => ({
			name: group.name,
			file: groupFile(group.name),
			vars: group.vars.map((v) => [v.name, v.default, v.description] as const),
		}))

	/** Other catalog pieces whose files this item installs: what it builds on. */
	const usesOf = (item: RegistryItem) => {
		const paths = new Set(item.files.map((file) => file.path))
		const self = renamed[item.name] ?? item.name
		const own = new Set(rootsOf.get(self) ?? [])
		return [...rootsOf].filter(([slug, roots]) =>
			slug !== self &&roots.length > 0 && roots.every((root) => paths.has(root)) && !roots.every((root) => own.has(root)),
		).map(([slug]) => slug)
	}

	const blockEntries: Readonly<Record<string, (typeof blocks)[keyof typeof blocks]>> = blocks
	const pieces = registry.items.map((item): Piece => {
		const targets = item.files.filter((file) => file.path !== "LICENSE")
		const block = Object.hasOwn(blockEntries, item.name) ? blockEntries[item.name] : undefined
		const app = starters[item.name]
		// its own files: a component's sources, a block's screen and helpers
		const own = new Set(block !== undefined ? [block.source, ...block.files] : rootsOf.get(renamed[item.name] ?? item.name) ?? [])
		const base = {
			name: item.name,
			title: item.title,
			description: item.description,
			install: install(item.name),
			packages: [...(item.dependencies ?? []), ...(item.devDependencies ?? [])].map(packageName),
			files: app !== undefined ? [`${targetRoot}/templates/${app.dir}/`] : targets.filter((file) => own.has(file.path)).map((file) => file.target.replace(/^~\//u, "")),
			installs: targets.length,
		}
		if (app !== undefined) {
			return { ...base, kind: "app", category: "App templates", url: `${site}/blocks/${item.name}`, uses: appPieces.get(item.name) ?? [], apps: [], api: [], example: null, examples: [] }
		}
		if (block !== undefined) {
			return {
				...base, kind: "block", category: `Blocks: ${blockCategories[block.category].title}`, url: `${site}/blocks/${item.name}`,
				uses: block.uses, apps: [], api: [], example: blockExample(item.name), examples: [], source: block.source,
			}
		}
		// a template's or block's phone install: listed with the template or block it belongs to
		const parent = /^(.+)-(?:native|core|tui)$/u.exec(item.name)?.[1]
		if (parent !== undefined && starters[parent] !== undefined) {
			return { ...base, kind: "app", category: "App templates", url: `${site}/blocks/${parent}`, uses: [], apps: [], api: [], example: null, examples: [] }
		}
		if (parent !== undefined && Object.hasOwn(blockEntries, parent)) {
			return { ...base, kind: "block", category: `Blocks: ${blockCategories[blockEntries[parent]!.category].title}`, url: `${site}/blocks/${parent}`, uses: [], apps: [], api: [], example: null, examples: [] }
		}
		// a piece's native view or host-free core: the same docs page as the piece, which installs both
		if (parent !== undefined && (groupOf.has(parent) || Object.hasOwn(nativeOnly, parent))) {
			const page = groupOf.has(parent) || nativeOnly[parent]?.page !== undefined
			const host = multiHost[parent]
			const view = item.name.endsWith("-tui") ? host?.views.tui : host?.views.native
			const own = new Set(item.name.endsWith("-core") ? [host?.core] : [host?.core, ...view ?? [], ...nativeOnly[parent]?.views ?? []])
			return {
				...base,
				files: targets.filter((file) => own.has(file.path)).map((file) => file.target.replace(/^~\//u, "")),
				kind: "component",
				category: groupOf.get(parent) ?? "Native",
				url: page ? `${site}${componentHref(parent)}` : `${site}/docs/components`,
				uses: usesOf(item),
				apps: appsOf(parent),
				api: groupOf.has(parent) ? [] : apiOf(parent),
				example: null,
				examples: [],
			}
		}
		const now = renamed[item.name]
		// an old block name installs the block it became
		if (now !== undefined && Object.hasOwn(blockEntries, now)) {
			return { ...base, kind: "block", category: `Blocks: ${blockCategories[blockEntries[now]!.category].title}`, url: `${site}/blocks/${now}`, uses: [], apps: [], api: [], example: null, examples: [], renamedTo: now }
		}
		if (item.name === "native-setup") {
			return { ...base, kind: "component", category: "App", url: `${site}/docs/installation#native`, uses: [], apps: [], api: [], example: null, examples: [] }
		}
		const slug = now ?? item.name
		const group = groupOf.get(slug)
		if (group === undefined) {
			// `domain` and `all`: bundles of every schema, or of everything
			return { ...base, kind: "bundle", category: "Bundles", url: `${site}/docs/components`, uses: [], apps: [], api: [], example: null, examples: [] }
		}
		return {
			...base,
			kind: "component",
			category: group,
			url: `${site}${componentHref(slug)}`,
			uses: usesOf(item),
			apps: appsOf(slug),
			api: apiOf(slug),
			...examplesOf(slug),
			...((api[slug]?.styling ?? []).length === 0 ? {} : { styling: stylingOf(slug) }),
			...(now === undefined ? {} : { renamedTo: now }),
			...(whenInstead[slug] === undefined ? {} : { instead: whenInstead[slug] }),
		}
	})

	const flagships = new Set(flagshipSlugs)
	const apps: Array<App> = Object.values(starters).map((template): App => {
		const root = `${targetRoot}/templates/${template.dir}`
		const folder = `src/templates/${template.dir}`
		const files = readdirSync(folder, { recursive: true, withFileTypes: true })
			.filter((file) => file.isFile() && file.name.endsWith(".ts") && !(file.parentPath === folder && file.name === "template.ts"))
			.map((file) => posix.relative(folder, posix.join(file.parentPath, file.name)))
			// the phone's screens install with `<slug>-native`
			.filter((file) => !file.startsWith("native/"))
			.sort()
		return {
			slug: template.slug,
			title: template.title,
			description: template.description,
			flagship: flagships.has(template.slug),
			url: `${site}/blocks/${template.slug}`,
			preview: `${site}/blocks/${template.slug}/preview`,
			install: install(template.slug),
			entry: template.entry,
			screens: template.screens,
			backend: template.backend,
			remove: template.remove,
			pieces: appPieces.get(template.slug) ?? [],
			root,
			files,
		}
	})
	// the flagships first, in the landing page's order, then the rest in the catalog's
	const rank = (app: App) => (app.flagship ? flagshipSlugs.indexOf(app.slug) : flagshipSlugs.length)
	apps.sort((a, b) => rank(a) - rank(b))

	const categories: ReadonlyArray<Category> = [
		...Object.entries(catalog).map(([name, entries]): Category => ({
			name, kind: "components", description: "", pieces: Object.keys(entries),
		})),
		...Object.entries(blockCategories).map(([key, { title, intro }]): Category => ({
			name: `Blocks: ${title}`, kind: "blocks", description: intro,
			pieces: Object.entries(blocks).filter(([, block]) => block.category === key).map(([name]) => name),
		})),
		{ name: "App templates", kind: "apps", description: "Whole apps to install and adapt: routes, pages, typed services with sample data, and agent tools.", pieces: apps.map((app) => app.slug) },
	]

	return { site, registry: registryName, cli: shadcn, categories, pieces, apps, setup: installation.sections.filter((section) => ["new-app", "existing-app", "monorepo"].includes(section.id)) }
}
