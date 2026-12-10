// What each tool answers, from the index alone: ranked search, and each piece, app, group and setup
// guide written out as Markdown an agent can act on.
import type { ApiField, ApiPart, App, McpIndex, Piece, SetupBlock, SetupSection } from "./types.ts"

// ── Search ──────────────────────────────────────────────────────────────────────────────────────

const stopWords = new Set([
	"a", "an", "and", "any", "are", "as", "at", "be", "by", "can", "do", "for", "from", "get", "give", "has", "have", "how",
	"i", "in", "into", "is", "it", "its", "kit", "let", "like", "me", "my", "need", "of", "on", "one", "or", "our", "piece",
	"pieces", "show", "shows", "so", "some", "something", "that", "the", "their", "them", "there", "this", "to", "ui", "uicontext",
	"use", "want", "we", "what", "when", "where", "which", "with", "you", "your", "component", "components", "build",
])

/** A rough stem, enough that "chats", "chat" and "chatting" meet. */
const stem = (word: string): string => {
	if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`
	if (word.length > 4 && /(?:ss|x|ch|sh)es$/u.test(word)) return word.slice(0, -2)
	if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) return word.slice(0, -1)
	if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3).replace(/(.)\1$/u, "$1")
	if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2).replace(/(.)\1$/u, "$1")
	return word
}

/** Words of a text: camelCase and kebab-case split, lowercased, stemmed. */
export const tokenize = (text: string): Array<string> =>
	text
		.replace(/([a-z\d])([A-Z])/gu, "$1 $2")
		.toLowerCase()
		.split(/[^a-z\d]+/u)
		.filter((word) => word.length > 1 && !stopWords.has(word))
		.map(stem)

// What developers call a thing, and what the catalog calls it. Each word also finds its neighbours,
// at a lower weight than the word itself.
const related: ReadonlyArray<ReadonlyArray<string>> = [
	["chat", "conversation", "message", "messenger"],
	["thread", "reply", "conversation", "discussion"],
	["comment", "discussion", "thread", "annotation", "mention"],
	["inbox", "notification", "activity", "triage", "unread"],
	["notification", "inbox", "bell", "alert", "toast"],
	["toast", "snackbar", "notification"],
	["ticket", "issue", "helpdesk", "support", "case"],
	["issue", "ticket", "task", "bug", "tracker"],
	["task", "issue", "todo", "checklist"],
	["deal", "crm", "pipeline", "opportunity", "sale", "customer"],
	["pipeline", "deal", "stage", "funnel"],
	["kanban", "board", "column", "lane"],
	["board", "kanban", "column", "card"],
	["canvas", "whiteboard", "diagram", "node", "infinite", "flow"],
	["whiteboard", "canvas", "sticky", "shape"],
	["diagram", "flow", "node", "edge", "graph"],
	["run", "execution", "history", "log", "step", "replay"],
	["execution", "run"],
	["log", "run", "event", "trace", "terminal"],
	["workflow", "automation", "flow", "trigger", "step"],
	["automation", "workflow", "trigger", "run"],
	["approval", "approve", "confirm", "confirmation", "decision", "consent", "permission"],
	["translate", "translation", "language", "locale", "label", "i18n", "rtl"],
	["language", "locale", "translation", "label"],
	["approve", "approval", "confirm", "confirmation"],
	["review", "approval", "diff", "change"],
	["agent", "assistant", "bot", "ai", "llm"],
	["assistant", "agent", "ai", "chat"],
	["bot", "agent", "automation"],
	["ai", "agent", "assistant", "llm", "model"],
	["prompt", "composer", "message", "input"],
	["composer", "prompt", "message", "input", "editor"],
	["dark", "scheme", "appearance", "light", "theme"],
	["light", "scheme", "appearance", "dark", "theme"],
	["appearance", "scheme", "theme", "dark", "light"],
	["scheme", "appearance", "theme", "dark", "light"],
	["modal", "dialog", "sheet"],
	["dialog", "modal", "confirm"],
	["drawer", "sheet", "panel", "side"],
	["popup", "popover", "dialog", "menu"],
	["dropdown", "menu", "select", "combobox"],
	["select", "dropdown", "combobox", "picker", "choice"],
	["autocomplete", "combobox", "suggestion", "typeahead"],
	["table", "grid", "data", "row", "column", "spreadsheet"],
	["grid", "table", "spreadsheet", "cell"],
	["spreadsheet", "grid", "table", "cell", "formula"],
	["database", "table", "record", "grid", "property"],
	["record", "detail", "property", "field"],
	["chart", "graph", "plot", "visualization"],
	["graph", "chart", "plot"],
	["dashboard", "chart", "stat", "metric", "kpi", "analytic"],
	["kpi", "stat", "metric", "number"],
	["metric", "stat", "kpi", "chart"],
	["analytic", "chart", "dashboard", "metric", "funnel", "retention"],
	["calendar", "date", "schedule", "agenda", "event", "booking"],
	["date", "calendar", "day", "today", "yesterday", "time"],
	["schedule", "calendar", "booking", "availability", "slot"],
	["booking", "schedule", "calendar", "appointment"],
	["upload", "file", "attachment", "drop", "dropzone"],
	["attachment", "upload", "file"],
	["file", "upload", "attachment", "tree"],
	["editor", "document", "rich", "text", "block", "page"],
	["document", "doc", "editor", "page", "wiki"],
	["doc", "document", "page", "wiki"],
	["wiki", "document", "page", "doc"],
	["note", "document", "page", "editor"],
	["search", "filter", "find", "query", "command"],
	["filter", "search", "facet", "query"],
	["palette", "command", "menu", "search"],
	["shortcut", "kbd", "keyboard", "hotkey"],
	["keyboard", "kbd", "shortcut"],
	["avatar", "person", "user", "profile", "presence"],
	["user", "person", "member", "avatar", "account", "people"],
	["people", "person", "member", "user", "team"],
	["member", "person", "team", "invite"],
	["team", "member", "people", "workspace"],
	["presence", "avatar", "online", "cursor"],
	["settings", "preference", "account", "form"],
	["login", "sign", "auth", "password"],
	["signin", "sign", "auth"],
	["auth", "sign", "login", "password"],
	["signup", "sign", "register"],
	["password", "auth", "sign", "reset"],
	["billing", "plan", "invoice", "payment", "checkout", "subscription"],
	["payment", "billing", "checkout", "card"],
	["pricing", "plan", "billing"],
	["sidebar", "shell", "navigation", "nav"],
	["navigation", "nav", "sidebar", "menu", "tab", "breadcrumb"],
	["nav", "navigation", "sidebar", "menu"],
	["layout", "shell", "frame", "page"],
	["shell", "layout", "sidebar", "frame"],
	["tab", "segment", "navigation"],
	["timeline", "activity", "history", "feed"],
	["feed", "activity", "timeline"],
	["history", "activity", "timeline", "version", "run"],
	["version", "history", "diff"],
	["diff", "change", "review", "compare"],
	["code", "diff", "terminal", "editor", "syntax"],
	["terminal", "log", "console", "code"],
	["email", "mail", "inbox", "message"],
	["mail", "email", "inbox"],
	["form", "field", "input", "validation"],
	["input", "field", "form", "text"],
	["field", "input", "form", "property"],
	["toggle", "switch", "checkbox"],
	["loading", "skeleton", "spinner", "progress"],
	["spinner", "loading", "progress"],
	["empty", "state", "placeholder"],
	["error", "state", "alert", "callout"],
	["tooltip", "hint", "hover"],
	["badge", "tag", "label", "status", "pill", "chip"],
	["tag", "badge", "label", "chip"],
	["status", "badge", "state"],
	["priority", "glyph", "status"],
	["voice", "speech", "audio", "microphone", "huddle"],
	["call", "huddle", "voice", "video"],
	["channel", "chat", "team"],
	["dm", "direct", "message", "chat"],
	["reaction", "emoji"],
	["design", "canvas", "layer", "frame", "inspector"],
	["layer", "canvas", "design"],
	["tree", "outline", "hierarchy", "file"],
	["onboarding", "setup", "checklist", "welcome", "tour"],
	["landing", "marketing", "hero", "pricing"],
	["marketing", "landing", "hero", "feature"],
]
const neighbours = new Map<string, Set<string>>()
for (const group of related) {
	const [head, ...rest] = group.map(stem)
	const set = neighbours.get(head!) ?? new Set<string>()
	for (const word of rest) set.add(word)
	neighbours.set(head!, set)
}

interface SearchDoc {
	readonly piece: Piece
	readonly terms: ReadonlyMap<string, number>
	readonly length: number
	readonly phrase: string
}

const weigh = (into: Map<string, number>, text: string, weight: number) => {
	for (const term of tokenize(text)) into.set(term, (into.get(term) ?? 0) + weight)
}

export interface Searcher {
	readonly search: (query: string, limit?: number) => ReadonlyArray<{ readonly piece: Piece; readonly score: number }>
}

/** Builds the search over every piece once; each query then scores against it. */
export const makeSearcher = (index: McpIndex): Searcher => {
	const appTitle = new Map(index.apps.map((app) => [app.slug, `${app.title} ${app.description}`]))
	const docs: ReadonlyArray<SearchDoc> = index.pieces.filter((piece) => piece.renamedTo === undefined).map((piece) => {
		const terms = new Map<string, number>()
		weigh(terms, piece.name, 3)
		weigh(terms, piece.title, 4)
		weigh(terms, piece.description, 2)
		weigh(terms, piece.category, 1)
		for (const example of piece.examples) weigh(terms, `${example.title} ${example.description}`, 0.6)
		for (const part of piece.api) {
			weigh(terms, part.name, 1.5)
			for (const [name] of [...part.props, ...part.events]) weigh(terms, name, 0.3)
		}
		// a piece made for a few apps speaks their domain; one used everywhere doesn't
		if (piece.apps.length > 0 && piece.apps.length <= 3) for (const app of piece.apps) weigh(terms, appTitle.get(app) ?? "", 0.3)
		if (piece.kind === "app") for (const screen of index.apps.find((app) => app.slug === piece.name)?.screens ?? []) weigh(terms, `${screen.title} ${screen.description}`, 0.3)
		const length = [...terms.values()].reduce((sum, weight) => sum + weight, 0)
		return { piece, terms, length, phrase: `${piece.name} ${piece.title}`.toLowerCase() }
	})
	const average = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length
	const frequency = new Map<string, number>()
	for (const doc of docs) for (const term of doc.terms.keys()) frequency.set(term, (frequency.get(term) ?? 0) + 1)
	const idf = (term: string) => {
		const n = frequency.get(term) ?? 0
		return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))
	}
	const kindWeight: Readonly<Record<Piece["kind"], number>> = { component: 1, block: 0.85, app: 0.8, bundle: 0.3 }

	return {
		search: (query, limit = 8) => {
			const words = tokenize(query)
			if (words.length === 0) return []
			// each query word, and its neighbours at a lower weight; a word keeps its strongest weight
			const wanted = new Map<string, number>()
			for (const word of words) {
				wanted.set(word, 1)
				for (const near of neighbours.get(word) ?? []) if (!wanted.has(near)) wanted.set(near, 0.45)
			}
			const lowered = query.toLowerCase().trim()
			const scored = docs.map((doc) => {
				let score = 0
				let matched = 0
				for (const [term, weight] of wanted) {
					const tf = doc.terms.get(term)
					if (tf === undefined) continue
					if (weight === 1) matched++
					// BM25, k1 = 1.2, b = 0.5: a long description counts a little less per word
					score += weight * idf(term) * ((tf * 2.2) / (tf + 1.2 * (0.5 + (0.5 * doc.length) / average)))
				}
				// most of the asked-for words in one piece beats one word many times
				score *= 0.5 + matched / words.length
				if (doc.phrase.includes(lowered) || lowered === doc.piece.name) score += 6
				return { piece: doc.piece, score: score * kindWeight[doc.piece.kind] }
			})
			return scored.filter((result) => result.score > 0).sort((a, b) => b.score - a.score).slice(0, limit)
		},
	}
}

// ── Lookups ─────────────────────────────────────────────────────────────────────────────────────

const normal = (text: string) => text.toLowerCase().replace(/[^a-z\d]+/gu, "")

/** A piece by install name, title, or the name of a part it exports (`AppShell`). */
export const findPiece = (index: McpIndex, name: string): Piece | undefined => {
	const key = normal(name)
	return index.pieces.find((piece) => piece.name === name)
		?? index.pieces.find((piece) => normal(piece.name) === key || normal(piece.title) === key)
		?? index.pieces.find((piece) => piece.api.some((part) => normal(part.name) === key))
}

/** An app by slug, title or the short name the landing page uses. */
export const findApp = (index: McpIndex, slug: string): App | undefined => {
	const key = normal(slug)
	return index.apps.find((app) => app.slug === slug) ?? index.apps.find((app) => normal(app.slug) === key || normal(app.title) === key)
}

// ── Markdown ────────────────────────────────────────────────────────────────────────────────────

const fence = (code: string, lang = "ts") => {
	const ticks = code.includes("```") ? "````" : "```"
	return `${ticks}${lang}\n${code}\n${ticks}`
}

const fieldLine = ([name, type, required, fallback, description]: ApiField) =>
	`- \`${name}\`: \`${type}\`${required ? " (required)" : ""}${fallback === null ? "" : `, default \`${fallback}\``}${description === "" ? "" : `. ${description}`}`

const partSection = (part: ApiPart) =>
	[
		`### ${part.name} (${part.kind})`,
		part.props.length === 0 ? "" : `${part.kind === "component" ? "Props" : part.kind === "type" ? "Fields" : "Options"}:\n${part.props.map(fieldLine).join("\n")}`,
		part.events.length === 0 ? "" : `Events it emits (handle in \`onEmit\`):\n${part.events.map(fieldLine).join("\n")}`,
		part.slots.length === 0 ? "" : `Slots: ${part.slots.map((slot) => `\`${slot}\``).join(", ")}`,
		part.agent.length === 0 ? "" : `What agents may do through it:\n${part.agent.map(([name, description, consequential]) => `- \`${name}\`${consequential ? " (a person confirms)" : ""}${description === "" ? "" : `: ${description}`}`).join("\n")}`,
	].filter((line) => line !== "").join("\n\n")

const pieceLine = (index: McpIndex, name: string) => {
	const piece = index.pieces.find((p) => p.name === name)
	return piece === undefined ? `\`${name}\`` : `\`${name}\` (${piece.title})`
}

export const formatSearch = (index: McpIndex, query: string, results: ReadonlyArray<{ readonly piece: Piece }>) => {
	if (results.length === 0) {
		return `Nothing matches "${query}". Try other words for what it does, or call list_categories to browse.`
	}
	return [
		`Pieces for "${query}", best first. Call get_piece with a name for its install command, API and example.`,
		"",
		...results.map(({ piece }, i) =>
			`${i + 1}. \`${piece.name}\`: ${piece.title} (${piece.kind === "component" ? piece.category : piece.kind === "app" ? "app template" : piece.category}). ${piece.description}`),
	].join("\n")
}

export const formatPiece = (index: McpIndex, piece: Piece): string => {
	if (piece.kind === "app") {
		const app = index.apps.find((a) => a.slug === piece.name)
		if (app !== undefined) return formatApp(index, app)
	}
	// a few apps say where to look; every app says nothing
	const appNames = piece.apps.slice(0, 4).map((slug) => {
		const app = index.apps.find((a) => a.slug === slug)
		return app === undefined ? `\`${slug}\`` : `\`${slug}\` (${app.title})`
	})
	const moreApps = piece.apps.length - appNames.length
	return [
		`# ${piece.title} (\`${piece.name}\`)`,
		piece.description,
		piece.renamedTo === undefined ? "" : `This is an old install name. It installs \`${piece.renamedTo}\`; use that name.`,
		`${piece.kind === "block" ? "Block" : piece.kind === "bundle" ? "Bundle" : "Component"} in ${piece.category}. Docs: ${piece.url}`,
		piece.instead === undefined ? "" : `Use \`${piece.instead[0]}\` instead when ${piece.instead[1]}.`,
		"## Install",
		fence(piece.install, "sh"),
		[
			`Writes ${piece.installs} file${piece.installs === 1 ? "" : "s"} you own and can edit.`,
			piece.files.length === 0 ? "" : ` Its own: ${piece.files.map((file) => `\`${file}\``).join(", ")}.`,
			piece.packages.length === 0 ? "" : ` Packages: ${piece.packages.map((name) => `\`${name}\``).join(", ")} (pin versions as in get_setup).`,
		].join(""),
		piece.uses.length === 0 ? "" : `Builds on (installed with it): ${piece.uses.map((name) => pieceLine(index, name)).join(", ")}.`,
		appNames.length === 0 ? "" : `Used in app templates: ${appNames.join(", ")}${moreApps > 0 ? ` and ${moreApps} more` : ""}. Call get_app to see how.`,
		piece.source === undefined ? "" : `Its screen is \`${piece.source.replace(/^src\//u, "src/ui/uicontext/components/")}\` once installed; read it for the props it takes.`,
		piece.example === null ? "" : `## Example\n\n${fence(piece.example.code)}`,
		piece.examples.length === 0 ? "" : `More examples on the docs page:\n${piece.examples.map((example) => `- ${example.title}${example.description === "" ? "" : `: ${example.description}`}`).join("\n")}`,
		piece.api.length === 0 ? "" : `## API\n\n${piece.api.map(partSection).join("\n\n")}`,
		piece.styling === undefined ? "" : [
			"## Styling",
			"Prefer a variant prop above. For other values, theme a group around the piece: `h.div.attrs(sx(stylex.createTheme(group, { var: value }))).children(piece)`.",
			...piece.styling.map((group) => `- \`${group.name}\` from \`${group.file}\`: ${group.vars.map(([name, fallback]) => `\`${name}\` (${fallback})`).join(", ")}`),
		].join("\n"),
	].filter((line) => line !== "").join("\n\n")
}

const tree = (files: ReadonlyArray<string>) => {
	const dirs = new Map<string, Array<string>>()
	for (const file of files) {
		const slash = file.lastIndexOf("/")
		const dir = slash === -1 ? "" : file.slice(0, slash + 1)
		dirs.set(dir, [...(dirs.get(dir) ?? []), file.slice(slash + 1)])
	}
	return [...dirs].map(([dir, names]) => `${dir === "" ? "./" : dir}  ${names.join(", ")}`).join("\n")
}

export const formatApp = (index: McpIndex, app: App): string => {
	const at = (file: string) => `\`${app.root}/${file}\``
	return [
		`# ${app.title} (\`${app.slug}\`)`,
		app.description,
		`${app.flagship ? "A flagship app template." : "An app template."} Page: ${app.url}. Live preview: ${app.preview}`,
		"## Install",
		fence(app.install, "sh"),
		`Installs the whole app into \`${app.root}/\`: pages, routes, services with sample data, agent tools and the browser entry, with every piece it uses. Set up the app first (get_setup).`,
		"## Adapt it",
		[
			`1. Run it: load ${at("main.ts")} from your page's script (\`<script type="module" src="/${app.root}/main.ts">\`) and give \`#app\` a height, such as \`#app { height: 100dvh }\`. It builds the app with \`createApp\`: the browser's router, agent tools, an offline notice, and sign-in when you turn it on. Inside an app that already routes, render \`${app.entry}\` from ${at("App.ts")}, which brings its own in-memory router.`,
			`2. Connect your backend: every read and write goes through the \`${app.backend.service}\` service in ${at(app.backend.file)}. Implement its interface over your API, then change one line: \`export const ${app.backend.service}Live = ${app.backend.service}.sample\` becomes your Layer, such as \`Layer.effect(${app.backend.service}, makeHttp${app.backend.service})\`.`,
			`3. Sign-in: delete \`auth: false\` in ${at("main.ts")} once your backend serves the session routes (\`/api/auth/*\`).`,
			`4. Make it yours: pages are one file per route. To drop a screen, delete its file in \`pages/\` and its route in ${at("routes.ts")}; TypeScript points at every link that still prints it. Agent tools are in ${at("agent.ts")}.`,
		].join("\n"),
		`What to delete once your own data flows:\n${app.remove.map((item) => `- ${item}`).join("\n")}`,
		`## Screens\n${app.screens.map((screen) => `- \`${screen.path}\` ${screen.title}: ${screen.description}`).join("\n")}`,
		`## Structure\nFiles under \`${app.root}/\`:\n${fence(tree(app.files), "text")}`,
		`## Pieces it's built from\n${app.pieces.map((name) => `- ${pieceLine(index, name)}`).join("\n")}\n\nCall get_piece with any of these for its API.`,
	].join("\n\n")
}

export const formatCategories = (index: McpIndex) =>
	[
		`${index.pieces.length} registry items in ${index.categories.length} groups. Call get_piece with a name, or get_app for an app template.`,
		"",
		...index.categories.map((category) =>
			`## ${category.name} (${category.pieces.length})\n${category.description === "" ? "" : `${category.description}\n`}${category.pieces.join(", ")}`),
	].join("\n")

const blockText = (index: McpIndex, block: SetupBlock): string => {
	if ("words" in block) return block.words
	if ("command" in block) return fence(block.command, "sh")
	if ("code" in block) return `${block.label}:\n${fence(block.code, block.lang ?? "ts")}`
	if ("install" in block) return fence(`npx ${index.cli} add ${index.registry}/${block.install}.json`, "sh")
	// get_piece gives the item's API; here, its install line
	if ("reference" in block) return fence(`npx ${index.cli} add ${index.registry}/${block.reference}.json`, "sh")
	if ("steps" in block) {
		return block.steps.map((step, i) => [`### ${i + 1}. ${step.title}`, ...step.blocks.map((inner) => blockText(index, inner))].join("\n\n")).join("\n\n")
	}
	if ("terms" in block) return block.terms.map(([term, description]) => `- ${term}: ${description}`).join("\n")
	if ("demo" in block) return ""
	return block.links.map(({ href, label }) => `- [${label}](${href.startsWith("/") ? `${index.site}${href}` : href})`).join("\n")
}

const sectionText = (index: McpIndex, section: SetupSection) =>
	[`## ${section.title}`, ...section.blocks.map((block) => blockText(index, block)).filter((text) => text !== "")].join("\n\n")

const setupChoices: ReadonlyArray<readonly [id: string, words: RegExp]> = [
	["monorepo", /mono|workspace|turbo|nx|pnpm-workspace/u],
	["existing-app", /exist|current|add|own/u],
	["new-app", /new|vite|fresh|scratch|start/u],
]

/** The Installation guide: one situation's steps, or all three. */
export const formatSetup = (index: McpIndex, framework?: string) => {
	const asked = framework?.toLowerCase().trim() ?? ""
	const id = asked === "" ? undefined : setupChoices.find(([, words]) => words.test(asked))?.[0]
	const sections = id === undefined ? index.setup : index.setup.filter((section) => section.id === id)
	const note = asked !== "" && id === undefined
		? `UiContext apps build with Vite and StyleX. For ${framework}, follow "Add to an existing app" with StyleX's plugin for your bundler in place of the Vite step, or start a new Vite app.\n\n`
		: ""
	return `# Installation\n\n${note}${sections.map((section) => sectionText(index, section)).join("\n\n")}\n\nFull guide: ${index.site}/docs/installation`
}
