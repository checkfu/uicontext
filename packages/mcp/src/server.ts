// The MCP server: five read-only tools over the index. The stdio command and the site's /mcp
// endpoint both serve it.
import { McpServer } from "@modelcontextprotocol/server"
import { z } from "zod"
import { findApp, findPiece, formatApp, formatCategories, formatPiece, formatSearch, formatSetup, makeSearcher, type Searcher } from "./query.ts"
import type { McpIndex } from "./types.ts"

export const version = "0.1.0"

const instructions = `UiContext is a registry of editable Effect UI and StyleX components, screens and whole app templates. Installing one copies its source into the app with the shadcn CLI.

- New app: call get_setup first, then install pieces.
- Looking for a piece: search_pieces with what it should do, in plain words; then get_piece for its install command, API and smallest example.
- Building a whole product (tracker, chat, CRM, docs, workflow builder, agent console, whiteboard): get_app shows a template to install and adapt.
Use the install commands as given.`

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] })
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

const searchers = new WeakMap<McpIndex, Searcher>()
const searcherOf = (index: McpIndex) => {
	const found = searchers.get(index)
	if (found !== undefined) return found
	const made = makeSearcher(index)
	searchers.set(index, made)
	return made
}

export const createServer = (index: McpIndex): McpServer => {
	const server = new McpServer({ name: "uicontext", title: "UiContext", version }, { capabilities: { tools: {} }, instructions })

	server.registerTool("search_pieces", {
		title: "Search pieces",
		description: "Find UiContext components, blocks and app templates for a need described in plain words, such as \"a list of chats grouped by date\" or \"approve an agent's action\". Returns the best matches with their names.",
		inputSchema: z.object({
			query: z.string().min(1).describe("What the piece should do or show"),
			limit: z.number().int().min(1).max(25).optional().describe("How many results, 8 by default"),
		}),
		annotations: readOnly,
	}, ({ query, limit }) => text(formatSearch(index, query, searcherOf(index).search(query, limit))))

	server.registerTool("get_piece", {
		title: "Get a piece",
		description: "One registry item by name (as search_pieces returns it): the install command, what it does, its API (props, options, events, slots and agent actions), the smallest working example, the pieces it builds on and the app templates that use it.",
		inputSchema: z.object({ name: z.string().min(1).describe("The install name, such as conversation-list, or a title or export name") }),
		annotations: readOnly,
	}, ({ name }) => {
		const piece = findPiece(index, name)
		if (piece !== undefined) return text(formatPiece(index, piece))
		const near = searcherOf(index).search(name, 5)
		return { ...text(`No piece is named "${name}".${near.length === 0 ? " Call search_pieces or list_categories." : ` Closest: ${near.map(({ piece }) => piece.name).join(", ")}.`}`), isError: true }
	})

	server.registerTool("get_app", {
		title: "Get an app template",
		description: "A complete app template: its install command, screens, file structure, the pieces it's built from, where the backend plugs in and how to adapt it. Leave slug empty to list every template.",
		inputSchema: z.object({
			slug: z.string().optional().describe("The template's slug, such as issue-tracker or team-chat"),
			name: z.string().optional().describe("The same as slug, as get_piece takes it"),
		}),
		annotations: readOnly,
	}, ({ slug: given, name }) => {
		const slug = given ?? name
		if (slug === undefined || slug.trim() === "") {
			return text(index.apps.map((app) => `- \`${app.slug}\`: ${app.title}${app.flagship ? " (flagship)" : ""}. ${app.description}`).join("\n"))
		}
		const app = findApp(index, slug)
		if (app !== undefined) return text(formatApp(index, app))
		return { ...text(`No app template is named "${slug}". Templates: ${index.apps.map((a) => a.slug).join(", ")}.`), isError: true }
	})

	server.registerTool("list_categories", {
		title: "List categories",
		description: "Every group in the catalog with the names of its pieces: components by kind, blocks by screen type, and the app templates.",
		annotations: readOnly,
	}, () => text(formatCategories(index)))

	server.registerTool("get_setup", {
		title: "Get setup steps",
		description: "The exact steps to set up an app for UiContext: commands, files and code. Without an argument, every path: a new Vite app, an existing app, and a monorepo package.",
		inputSchema: z.object({ framework: z.string().optional().describe("\"new\" (a new Vite app), \"existing\", or \"monorepo\"; or the app's bundler or framework") }),
		annotations: readOnly,
	}, ({ framework }) => text(formatSetup(index, framework)))

	return server
}
