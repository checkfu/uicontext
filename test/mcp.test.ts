import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { describe, expect, it } from "vitest"
import { formatSetup, makeSearcher } from "../packages/mcp/src/query.ts"
import { makeWorker } from "../packages/mcp/src/worker.ts"
import { buildIndex } from "../scripts/mcp-index.ts"
import { blocks } from "../scripts/blocks.ts"
import { catalog, itemUrl } from "../scripts/catalog.ts"
import { componentHref } from "../www/src/components.ts"
import { buildItems } from "../scripts/registry-items.ts"
import { displaySource } from "../www/src/exampleText.ts"
import { searchCases } from "./mcp-search-cases.ts"

const index = buildIndex()
const registry = { items: buildItems() }
const names = new Set(index.pieces.map((piece) => piece.name))

/** What a source file exports by name: declarations, and names re-exported in braces. */
const exportsOf = (file: string): Set<string> => {
	const source = readFileSync(file, "utf8")
	const declared = [...source.matchAll(/^export (?:declare )?(?:const|let|function|interface|type|class|enum) (\w+)/gmu)].map((m) => m[1]!)
	const listed = [...source.matchAll(/^export (?:type )?\{([^}]*)\}/gmu)].flatMap((m) => m[1]!.split(",").map((part) => part.trim().split(/\s+as\s+/u).at(-1)!.replace(/^type\s+/u, "")))
	// `export * from "./X.core.ts"` passes on everything the core exports
	const passed = [...source.matchAll(/^export \* from "(\.\/[^"]+)"/gmu)].flatMap((m) => [...exportsOf(join(dirname(file), m[1]!))])
	return new Set([...declared, ...listed, ...passed].filter((name) => name !== ""))
}
/** Where an example's import lives in this repository. */
const sourceOf = (path: string) => path.replace(/^(?:\.\/ui\/uicontext\/components|src\/ui\/uicontext\/components)\//u, "src/")

describe("the MCP index", () => {
	it("covers every registry item", () => {
		expect([...names].sort()).toEqual(registry.items.map((item) => item.name).sort())
	})

	it("gives every catalog component its example, taken from a file that exists", () => {
		for (const slug of Object.values(catalog).flatMap((group) => Object.keys(group))) {
			const piece = index.pieces.find((p) => p.name === slug)
			expect(piece?.example, slug).not.toBeNull()
		}
		for (const piece of index.pieces) {
			if (piece.example === null) continue
			// a block's is its preview, cut from the file: the block test below checks it
			if (piece.kind !== "block") expect(piece.example.code, piece.name).toBe(displaySource(readFileSync(piece.example.file, "utf8")))
			// the code names the piece's own files, where the install puts them
			expect(piece.example.code, piece.name).toMatch(/(?:from |import )"\.\/ui\/uicontext\//u)
			expect(piece.example.code, piece.name).not.toContain("../../../")
		}
	})

	it("gives every block its preview as usage: its own source imported, every other name imported, shown or named as the app's", () => {
		for (const [slug, block] of Object.entries(blocks)) {
			const example = index.pieces.find((p) => p.name === slug)?.example
			expect(example, slug).toBeTruthy()
			const code = example!.code
			expect(code, slug).toContain(`from "${displaySource(`"../../../../${block.source}"`).slice(1, -1)}"`)
			const text = readFileSync(example!.file, "utf8")
			// what the preview file imports or declares at the top level, so a cut could leave it behind
			const names = [
				...[...text.matchAll(/^import (?:type )?(?:\{([^}]*)\}|\* as (\w+)) from/gmu)].flatMap((m) => m[2] !== undefined ? [m[2]] : m[1]!.split(",").map((n) => n.trim().replace(/^type\s+/u, "").split(/\s+as\s+/u).at(-1)!)),
				...[...text.matchAll(/^(?:export )?const (\w+)/gmu)].map((m) => m[1]!),
			].filter((n) => n !== "")
			const lines = code.split("\n")
			const head = lines.filter((l) => l.startsWith("import ") || l.startsWith("// your app's own")).join("\n")
			const body = lines.filter((l) => !head.includes(l) || l === "").join("\n")
			const used = (where: string, name: string) => new RegExp(`(?<![\\w.])${name}(?![\\w])`, "u").test(where)
			const declaredHere = (name: string) => new RegExp(`^(?:export )?const ${name}\\b`, "mu").test(body)
			expect(names.filter((name) => used(body, name) && !declaredHere(name) && !used(head, name)), slug).toEqual([])
		}
	})

	it("matches the catalog: every piece's name, words, install command and docs page", () => {
		const slugs = Object.values(catalog).flatMap((group) => Object.entries(group))
		for (const [slug, [title, description]] of slugs) {
			const piece = index.pieces.find((p) => p.name === slug)
			expect(piece, slug).toBeDefined()
			expect([piece!.title, piece!.description], slug).toEqual([title, description])
			expect(piece!.install, slug).toBe(`npx shadcn@latest add ${itemUrl(slug)}`)
			expect(piece!.url, slug).toBe(`https://uicontext.com${componentHref(slug)}`)
		}
		// a piece's native view and core list as components too, on the piece's page
		const components = index.pieces.filter((p) => p.kind === "component" && p.renamedTo === undefined && !/-(native|core|tui)$/u.test(p.name) && p.name !== "native-setup").map((p) => p.name)
		expect(components.sort()).toEqual(slugs.map(([slug]) => slug).sort())
		expect(index.pieces.filter((p) => p.kind === "bundle").map((p) => p.name).sort()).toEqual(["all", "domain"])
		const members = index.pieces.find((p) => p.name === "members-native")
		expect([members?.kind, members?.category, members?.url]).toEqual(["component", "Settings", `https://uicontext.com${componentHref("members")}`])
		expect(members?.files).toContain("src/ui/uicontext/components/native/Members.ts")
		expect(index.pieces.find((p) => p.name === "grouped-list-native")?.api.map((part) => part.name)).toContain("GroupedRow")
	})

	it("names only what the source exports today: no renamed parts, imports or callbacks, no deprecated props", () => {
		const stale: Array<string> = []
		// a part may be a type from a piece it builds on; a renamed one is exported nowhere. A type
		// may be the private shape of a prop, described but not imported.
		const sources = [...new Set(registry.items.flatMap((i) => i.files.map((f) => f.path)))].filter((path) => path.endsWith(".ts"))
		const exported = new Set(sources.flatMap((path) => [...exportsOf(path)]))
		const declared = new Set(sources.flatMap((path) => [...readFileSync(path, "utf8").matchAll(/^(?:export )?(?:const|interface|type) (\w+)/gmu)].map((m) => m[1]!)))
		for (const piece of index.pieces) {
			for (const part of piece.api) {
				if (!(part.kind === "type" ? declared : exported).has(part.name)) stale.push(`${piece.name}: ${part.name} isn't in the source`)
				const own = new Set([...part.props, ...part.events].map(([name]) => name))
				for (const [name, , , , words] of [...part.props, ...part.events]) {
					if (/^@deprecated\b/u.test(words)) stale.push(`${piece.name}: ${part.name}.${name} is deprecated`)
					// a callback a description names is one the part has (`onBlur` is a Form mode)
					for (const [, callback] of words.matchAll(/`(on[A-Z]\w*)`/gu)) if (!own.has(callback!) && callback !== "onBlur") stale.push(`${piece.name}: ${part.name}.${name} names ${callback}`)
				}
			}
			for (const [, list, from] of (piece.example?.code ?? "").matchAll(/^import (?:type )?\{([^}]*)\} from "(\.\/ui\/uicontext\/components\/[^"]+)"/gmu)) {
				const file = sourceOf(from!)
				if (!existsSync(file)) {
					stale.push(`${piece.name}: example imports ${from}`)
					continue
				}
				const has = exportsOf(file)
				for (const name of list!.split(",").map((n) => n.trim().replace(/^type\s+/u, "").split(/\s+as\s+/u)[0]!).filter((n) => n !== "")) {
					if (!has.has(name)) stale.push(`${piece.name}: example imports ${name} from ${from}`)
				}
			}
			for (const group of piece.styling ?? []) {
				const file = sourceOf(group.file)
				if (!existsSync(file) || !exportsOf(file).has(group.name)) stale.push(`${piece.name}: ${group.name} isn't in ${group.file}`)
			}
		}
		expect(stale).toEqual([])
	})

	it("points only at pieces and apps that exist", () => {
		const apps = new Set(index.apps.map((app) => app.slug))
		for (const piece of index.pieces) {
			for (const name of piece.uses) expect(names.has(name), `${piece.name} uses ${name}`).toBe(true)
			for (const app of piece.apps) expect(apps.has(app), `${piece.name} in ${app}`).toBe(true)
		}
		for (const category of index.categories) for (const name of category.pieces) expect(names.has(name), `${category.name}: ${name}`).toBe(true)
		expect(index.apps.filter((app) => app.flagship).map((app) => app.slug)).toContain("issue-tracker")
	})

	it("finds the right piece for what developers ask", () => {
		const searcher = makeSearcher(index)
		const misses = searchCases.flatMap(([query, expected]) => {
			const top = searcher.search(query, 3).map(({ piece }) => piece.name)
			return top.some((name) => expected.includes(name)) ? [] : [`${query} → ${top.join(", ")}`]
		})
		expect(misses).toEqual([])
		expect(searchCases.length).toBeGreaterThanOrEqual(20)
	})

	it("picks the setup guide's section from the framework", () => {
		expect(formatSetup(index, "monorepo")).toContain("Install into a monorepo")
		expect(formatSetup(index, "monorepo")).not.toContain("Start a new app")
		expect(formatSetup(index, "vite")).toContain("npm create vite@latest")
		expect(formatSetup(index)).toContain("Add to an existing app")
	})
})

describe("the MCP server", () => {
	// the site's endpoint, called the way a remote client calls it
	const connect = async () => {
		const worker = makeWorker(index)
		const assets = { fetch: () => Promise.resolve(new Response("site")) }
		const client = new Client({ name: "test", version: "1.0.0" })
		await client.connect(new StreamableHTTPClientTransport(new URL("https://uicontext.com/mcp"), {
			fetch: (input, init) => worker.fetch(new Request(input, init), { ASSETS: assets }),
		}))
		return client
	}
	const textOf = (result: { readonly content?: ReadonlyArray<{ readonly type: string; readonly text?: string }> }) =>
		(result.content ?? []).map((block) => block.text ?? "").join("\n")

	it("offers the five tools and answers each", async () => {
		const client = await connect()
		const { tools } = await client.listTools()
		expect(tools.map((tool) => tool.name).sort()).toEqual(["get_app", "get_piece", "get_setup", "list_categories", "search_pieces"])

		expect(textOf(await client.callTool({ name: "search_pieces", arguments: { query: "a list of chats grouped by date" } }))).toMatch(/1\. `conversation-list`/u)
		const piece = textOf(await client.callTool({ name: "get_piece", arguments: { name: "conversation-list" } }))
		expect(piece).toContain("npx shadcn@latest add https://uicontext.com/r/conversation-list.json")
		expect(piece).toContain("ConversationList(h, {")
		expect(piece).toContain("`ai-chat` (Chat)")
		expect(piece).toContain("RequestedRename")
		expect(piece).toContain("Use `agent-list` instead when the list is of agents, not chats.")
		const app = textOf(await client.callTool({ name: "get_app", arguments: { slug: "issue-tracker" } }))
		expect(app).toContain("npx shadcn@latest add https://uicontext.com/r/issue-tracker.json")
		expect(app).toContain("services/Issues.ts")
		// `name`, as get_piece takes it, finds the template too
		expect(textOf(await client.callTool({ name: "get_app", arguments: { name: "issue-tracker" } }))).toBe(app)
		expect(textOf(await client.callTool({ name: "list_categories", arguments: {} }))).toContain("## Chat")
		expect(textOf(await client.callTool({ name: "get_setup", arguments: { framework: "new" } }))).toContain("https://uicontext.com/r/app-setup.json")

		const missing = await client.callTool({ name: "get_piece", arguments: { name: "no-such-thing" } })
		expect(missing.isError).toBe(true)
		await client.close()
	})

	it("leaves every other path to the static site", async () => {
		const worker = makeWorker(index)
		const response = await worker.fetch(new Request("https://uicontext.com/docs"), { ASSETS: { fetch: () => Promise.resolve(new Response("site")) } })
		expect(await response.text()).toBe("site")
	})
})
