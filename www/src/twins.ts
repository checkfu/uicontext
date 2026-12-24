// Every page's Markdown twin, for coding agents: `/docs/components/button.md` beside
// `/docs/components/button`, plus `/llms.txt`, an index of the twins, and `/llms-full*.txt`, the twins
// themselves. Each twin prints the data its page renders (the catalog, the examples' files, the API
// reference, the guides), never the page's HTML. The server entry serves them; the build writes them.
import composerSource from "../../verification/registry-consumer/cases/composer/src/entry.ts?raw"
import toolsSource from "../../verification/registry-consumer/cases/contracts/src/entry.ts?raw"
import editorSource from "../../verification/registry-consumer/cases/contracts/src/notes.ts?raw"
import tableSource from "../../verification/registry-consumer/cases/contracts/src/workflows.ts?raw"
import type { ApiEntry, ApiRow } from "../../scripts/api-reference.ts"
import { blockCategories, blocks } from "../../scripts/blocks.ts"
import { whenInstead } from "../../scripts/catalog.ts"
import { starters, templateSource } from "../../scripts/starters.ts"
import { keysOf } from "../../src/Kbd.ts"
import { type ThemeName, themeNames, themeValues } from "../../src/themeValues.ts"
import { templateThemes } from "../../tokens/source.ts"
import { patterns } from "./AiInterfaces.ts"
import { checkedBy, kb, kindLabel, report, summary } from "./Quality.ts"
import { blockUsage, sourceText, templateFiles } from "./BlockSource.ts"
import { type CatalogItem, categories, componentHref, componentOf, installCommand, itemGuides, sourceHref } from "./components.ts"
import { type ContractSlug, contractOf } from "./ComponentContracts.ts"
import { examplesOf, loadText } from "./examples/index.ts"
import { displaySource, splitUsage } from "./exampleText.ts"
import { api } from "./generated/api.ts"
import { mcpPackagePublished, mcpUrl } from "./agentsGuide.ts"
import { type Guide, type GuideBlock, guides } from "./guides.ts"
import { installCommandFor } from "./Install.ts"
import { ownBackend, workedExample } from "./ownBackend.ts"
import { pieceOf } from "./pieces/all.ts"
import { absolute, itemGuidePages, pageAt, repository, siteDescription, siteName, twinPath, twinPaths } from "./pages.ts"
import { cssVariables, styleXUsage, tokensJson } from "./theme-editor/exports.ts"

const contractSources: Readonly<Record<ContractSlug, string>> = {
	editor: editorSource,
	"data-grid": tableSource,
	composer: composerSource,
	"agent-tools": toolsSource,
}

// The registry pieces each template's files import, by its folder: what the landing page lists.
const piecesByFile = import.meta.glob<ReadonlyArray<string>>("../../src/templates/*/template.ts", { query: "?pieces", import: "default", eager: true })
const piecesOf = (dir: string): ReadonlyArray<string> => piecesByFile[`../../src/templates/${dir}/template.ts`] ?? []

/** The examples folder, as the repository holds it. */

// —— Markdown helpers ——

/** The twin's absolute address, for links: the page's twin, or the page itself when it has none. */
const mdUrl = (path: string) => absolute(twinPath(path) ?? path)
const mdLink = (label: string, path: string) => `[${label}](${mdUrl(path)})`

/**
 * A fenced block long enough to hold any backticks in `code`. `title` names the file it is: the
 * repository's, or for an example the file in your app, with `source` the repository file it comes from.
 */
const fence = (code: string, lang = "ts", title?: string, source?: string) => {
	const longest = Math.max(2, ...[...code.matchAll(/`+/gu)].map((match) => match[0].length))
	const ticks = "`".repeat(longest + 1)
	const info = `${title === undefined ? "" : ` title="${title}"`}${source === undefined ? "" : ` source="${source}"`}`
	return `${ticks}${lang}${info}\n${code.replace(/\n+$/u, "")}\n${ticks}`
}

/** Inline code that survives backticks and a table's pipes. */
const code = (text: string, inTable = false) => {
	const escaped = inTable ? text.replaceAll("|", "\\|").replace(/\s*\n\s*/gu, " ") : text
	return escaped.includes("`") ? `\`\` ${escaped} \`\`` : `\`${escaped}\``
}

/** Prose as written, with `<` escaped outside code spans so "gradient:<name>" doesn't read as a tag. */
const words = (text: string) =>
	text.split(/(`[^`]+`)/u).map((part, i) => (i % 2 === 1 ? part : part.replaceAll("<", "\\<"))).join("")

/** Prose in a table cell: no line breaks, pipes escaped. */
const cell = (text: string) => (text === "" ? "—" : words(text).replace(/\s*\n\s*/gu, " ").replaceAll("|", "\\|"))

const table = (head: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<string>>) =>
	[`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((row) => `| ${row.join(" | ")} |`)].join("\n")

/** Joins a twin's blocks with blank lines, dropping empty ones. */
const doc = (...blocks: ReadonlyArray<string | null | undefined | false | ReadonlyArray<string>>) =>
	`${blocks.flat().filter((block): block is string => typeof block === "string" && block !== "").join("\n\n")}\n`

const header = (title: string, description: string, path: string) =>
	[`# ${title}`, `> ${words(description).replace(/\s*\n\s*/gu, " ")}`, `Page: ${absolute(pageAt(path).path)}`].join("\n\n")

/** The install command, as the page shows it. */
const install = (item: string) => fence(installCommandFor("npm", item), "sh")

// —— Guides ——

const guideBlock = (block: GuideBlock, depth: number): string => {
	if ("words" in block) return block.words
	if ("command" in block) return fence(block.command, "sh")
	// a label that names a file says which file the code goes in
	if ("code" in block) return `${/^[\w./-]+\.\w+$/u.test(block.label) ? `${code(block.label)}:\n\n` : ""}${fence(block.code, block.lang ?? "ts")}`
	if ("install" in block) return install(block.install)
	if ("reference" in block) return [install(block.reference), apiSection(block.reference)].filter((part): part is string => typeof part === "string" && part !== "").join("\n\n")
	if ("steps" in block) {
		return block.steps.map((step, i) => [`${"#".repeat(depth + 1)} ${i + 1}. ${step.title}`, ...step.blocks.map((inner) => guideBlock(inner, depth + 1))].join("\n\n")).join("\n\n")
	}
	if ("demo" in block) return ""
	if ("terms" in block) return block.terms.map(([term, description]) => `- **${term}**: ${description}`).join("\n")
	return `Read next: ${block.links.map(({ href, label }) => mdLink(label, href)).join(", ")}.`
}

const guideTwin = (guide: Guide) =>
	doc(
		header(guide.title, guide.description, guide.path),
		...guide.sections.map((section) => [`## ${section.title}`, ...section.blocks.map((block) => guideBlock(block, 2)).filter((text) => text !== "")].join("\n\n")),
	)

const aiInterfacesTwin = () => {
	const page = pageAt("/docs/ai-interfaces")
	return doc(
		header("AI interfaces", "Which pieces to use, from the first message to the result someone reviews.", page.path),
		...patterns.map(({ title, description, links }) =>
			[`## ${title}`, description, links.map(([label, href, detail]) => `- ${mdLink(label, href)}: ${detail}`).join("\n")].join("\n\n")),
	)
}

const qualityTwin = () => {
	const description = "What every piece must pass before the site deploys, and what each one measured in CI."
	if (report === undefined) return doc(header("Quality", description, "/quality"), "This build has no measurements. CI writes them with `bun scripts/quality.ts` before it builds the site.")
	const { totals, groups } = summary(report)
	const rows = [...report.pieces].sort((a, b) => (b.size?.jsGzip ?? -1) - (a.size?.jsGzip ?? -1) || a.title.localeCompare(b.title))
	return doc(
		header("Quality", description, "/quality"),
		"## Totals",
		totals.map(([figure, label]) => `- ${figure} ${label}`).join("\n"),
		`Measured on commit [${report.commit.slice(0, 7)}](${repository}/commit/${report.commit}).`,
		"## Checks",
		"Every push runs these. The site deploys only when all pass.",
		...groups.map(([title, checks]) => [`### ${title}`, checks.map((check) =>
			`- [${check.name}](${sourceHref(check.path)})${check.count === undefined ? "" : ` (${check.count})`}: ${words(check.text)}`).join("\n")].join("\n\n")),
		"## Every piece",
		"Sizes are minified and gzipped.",
		// an item whose docs are a guide (the label packs, the setup) is named by that guide
		table(["Piece", "Kind", "JS", "CSS", "Tests", "Checked by"], rows.map((piece) => [
			mdLink(piece.title, itemGuides[piece.slug] ?? piece.href), kindLabel[piece.kind],
			piece.size === null ? "—" : kb(piece.size.jsGzip), piece.size === null ? "—" : kb(piece.size.cssGzip),
			String(piece.tests), cell(checkedBy(piece)),
		])),
	)
}

// —— Components ——

/** Where an example file goes in your app: beside the installed source, so its imports resolve. */
const appFile = (file: string) => `src/${file.split("/").at(-1) ?? file}`

/** The install line for what an example needs beyond its page's item, as the page shows it. */
const alsoUses = (uses: string | undefined) => {
	const slugs = uses?.split(" ") ?? []
	if (slugs.length === 0) return []
	const names = new Intl.ListFormat("en", { type: "conjunction" }).format(slugs.map((slug) => componentOf(slug)?.title ?? "Domain"))
	return [`This example also uses ${names}. Install ${slugs.length === 1 ? "it" : "them"} too:`, fence(installCommand(...slugs), "sh")]
}

const exampleSentence = (item: CatalogItem, example: { readonly title: string; readonly description?: string }, demo: boolean) =>
	words(example.description ?? "") || (demo ? null : `${item.title} in “${example.title}”.`)

const propsTable = (entry: ApiEntry) => {
	const defaults = entry.props.some((row) => row.default !== null)
	const name = (row: ApiRow) => `${code(row.name, true)}${row.required ? " (required)" : ""}`
	return defaults
		? table(["Name", "Type", "Default", "Description"], entry.props.map((row) => [name(row), code(row.type, true), row.default === null ? "—" : code(row.default, true), cell(row.description)]))
		: table(["Name", "Type", "Description"], entry.props.map((row) => [name(row), code(row.type, true), cell(row.description)]))
}

const apiSection = (slug: string) => {
	const entries = api[slug]?.entries ?? []
	if (entries.length === 0) return null
	const single = entries.length === 1
	return [
		"## API reference",
		...entries.map((entry) => [
			single ? null : `### ${entry.name} (${entry.kind === "component" ? "component" : entry.kind === "type" ? "type" : "view function"})`,
			entry.props.length === 0 ? null : `**${entry.kind === "component" ? "Props" : entry.kind === "type" ? "Fields" : "Options"}**\n\n${propsTable(entry)}`,
			entry.events.length === 0 ? null : `**Events**\n\n${table(["Event", "Payload", "Description"], entry.events.map((row) => [code(row.name, true), code(row.type, true), cell(row.description)]))}`,
			entry.slots.length === 0 ? null : `**Slots**: ${entry.slots.map((slot) => code(slot)).join(", ")}`,
			entry.agent.length === 0 ? null : `**Agent actions**\n\n${table(["Action", "Description"], entry.agent.map((action) => [`${code(action.name, true)}${action.consequential ? " (asks first)" : ""}`, cell(action.description)]))}`,
		].filter((part) => part !== null).join("\n\n")),
		...(api[slug]?.styling ?? []).map((group) => [
			`### Styling: ${code(group.name)}`,
			group.description === "" ? null : group.description,
			table(["Variable", "Default", "Description"], group.vars.map((v) => [code(v.name, true), code(v.default, true), cell(v.description)])),
		].filter((part) => part !== null).join("\n\n")),
	].join("\n\n")
}

const keyName = (combo: string) =>
	combo === "letters" ? "A–Z" : combo === "digits" ? "0–9" : keysOf(combo, { mac: false }).map((key) => key.spoken).join("+")

const keyboardSection = (slug: string) => {
	const rows = pieceOf(slug)?.keyboard ?? []
	if (rows.length === 0) return null
	return [
		"### Keys",
		table(["Keys", "Does"], rows.map((row) => [cell(row.keys.map(keyName).join(", ")), cell(row.does)])),
		"On a Mac, Control is Command and Alt is Option. Left and Right trade places in right-to-left text.",
	].join("\n\n")
}

/** Blocks and templates built with `slug`, for the twin's Used in list. */
const usedIn = (slug: string) => [
	...Object.entries(starters).filter(([, template]) => piecesOf(template.dir).includes(slug)).map(([key, template]) => mdLink(template.title, `/blocks/${key}`)),
	...Object.entries(blocks).filter(([, block]) => (block.uses as ReadonlyArray<string>).includes(slug)).map(([key, block]) => mdLink(block.title, `/blocks/${key}`)),
]

const componentTwin = async (item: CatalogItem) => {
	const path = `/docs/components/${item.slug}`
	const folder = examplesOf(item.slug)
	const contract = contractOf(item.slug)
	const files = api[item.slug]?.files ?? []
	const dependencies = api[item.slug]?.dependencies ?? []
	const shown = [...(folder?.demo === undefined ? [] : [folder.demo]), ...(folder?.examples ?? [])]
	// each sample data file once, after the examples that import it
	const dataFiles = [...new Set(shown.flatMap((example) => example.files.slice(1)))]
	const text = async (file: string) => displaySource(await loadText(file))
	const usage = folder?.usage === undefined ? undefined : splitUsage(await loadText(folder.usage))
	const examples = await Promise.all(shown.map(async (example, i) =>
		[
			`### ${example.title}`,
			exampleSentence(item, example, i === 0 && folder?.demo !== undefined) ?? "",
			...alsoUses(example.uses),
			fence(await text(example.file), "ts", appFile(example.file), `www/src/examples/${example.file}`),
		].join("\n\n")))
	const data = await Promise.all(dataFiles.map(async (file) => fence(await text(file), "ts", appFile(file), `www/src/examples/${file}`)))
	const used = usedIn(item.slug)
	return doc(
		header(item.title, item.description, path),
		insteadLine(item),
		"## Installation",
		install(item.slug),
		files.length === 0 ? null : [`It writes these files:`, files.map((file) => `- ${code(file)}`).join("\n")],
		dependencies.length === 0 ? null : `And installs the npm packages ${dependencies.map((dependency) => code(dependency)).join(", ")}.`,
		`Source: ${item.sources.map((file) => `[${file}](${sourceHref(file)})`).join(", ")}.`,
		usage === undefined ? null : ["## Usage", fence([usage.imports, usage.snippet].filter((part) => part !== "").join("\n\n"))],
		examples.length === 0 ? null : ["## Examples", "Each example is a complete file. Its imports point where the CLI installs the source.", ...examples],
		data.length === 0 ? null : ["### Sample data", "The examples above import these files.", ...data],
		apiSection(item.slug),
		contract === undefined ? null : ["## Wiring it to your app", ...contract.guidance.map(words), `A complete app example, from ${code(contract.file)}:`,
			fence(contractSources[contract.slug].trimEnd(), "ts", `src/${contract.file}`, `verification/registry-consumer/cases/${contract.fixture}/src/${contract.file}`)],
		pieceOf(item.slug) === undefined ? null : [
			"## Keyboard and accessibility",
			keyboardSection(item.slug),
			(pieceOf(item.slug)?.accessibility ?? []).map((note) => `- ${words(note)}`).join("\n"),
		].filter((part): part is string => part !== null && part !== ""),
		// a few, not every block that uses a primitive
		used.length === 0 ? null : ["## Used in", used.slice(0, 5).map((link) => `- ${link}`).join("\n")],
	)
}

/** The piece to use instead, under the lede, as the page shows it. */
const insteadLine = (item: CatalogItem) => {
	const entry = Object.hasOwn(whenInstead, item.slug) ? whenInstead[item.slug] : undefined
	const other = entry === undefined ? undefined : componentOf(entry[0])
	if (entry === undefined || other === undefined) return null
	return `Use ${mdLink(other.title, `/docs/components/${other.slug}`)} instead when ${entry[1]}.`
}

/** A component in a list: its title linking to its twin, its install name, and what it's for. */
const itemLine = (slug: string) => {
	const item = componentOf(slug)
	return `- ${mdLink(item?.title ?? slug, componentHref(slug))} (${code(slug)})${item === undefined ? "" : `: ${words(item.description)}`}`
}

const componentsTwin = () => {
	const page = pageAt("/docs/components")
	return doc(
		header("Components", page.description, page.path),
		`Install any of them with ${code(installCommandFor("npm", "<name>"))}, where the name is the one in brackets.`,
		...categories.map(({ title, items }) => [`## ${title}`, items.map((item) => itemLine(item.slug)).join("\n")].join("\n\n")),
	)
}

// —— Blocks and templates ——

const blockTwin = async (slug: keyof typeof blocks) => {
	const block = blocks[slug]
	const path = `/blocks/${slug}`
	const files: ReadonlyArray<string> = [block.source, ...block.files]
	const sources = await Promise.all(files.map(async (file) => fence(await sourceText(file), "ts", file)))
	const usage = await blockUsage(slug)
	return doc(
		header(block.title, block.description, path),
		`A screen in ${blockCategories[block.category].title}. Preview it at ${absolute(`${path}/preview`)}.`,
		"## Installation",
		install(slug),
		["## Components used", (block.uses as ReadonlyArray<string>).map(itemLine).join("\n")],
		usage !== undefined && ["## Usage", "The preview's own code: the block with sample data, answering what it asks the way an app does.", fence(usage)],
		["## Source", files.length === 1 ? "As written in the repository:" : `As written in the repository. ${code(block.source)} is the screen; the other files are pieces it imports.`, ...sources],
	)
}

/** A template's files as a tree, its own first, then the shared ones it installs. */
const fileTree = (dir: string) => {
	const own = templateFiles(dir).sort()
	const shared = templateFiles("shared").sort()
	return [`${dir}/`, ...own.map((file) => `  ${file}`), "shared/", ...shared.map((file) => `  ${file}`)].join("\n")
}

const templateTwin = (slug: string) => {
	const template = starters[slug]
	if (template === undefined) return ""
	const path = `/blocks/${slug}`
	const { title, description, dir, entry, screens, backend, remove } = template
	const pieces = piecesOf(dir)
	const theme = templateThemes[slug]
	const own = ownBackend[slug]
	return doc(
		header(title, description, path),
		`An app template: a complete app with sample data and agent tools.${theme === undefined ? "" : ` It starts in the ${mdLink(themeValues[theme].label, `/themes/${theme}`)} theme.`} Preview it at ${absolute(`${path}/preview`)}.`,
		"## Installation",
		install(slug),
		"It installs the whole app, with its pages, sample data and agent tools. Every file is yours to edit.",
		["## Run it",
			`Import ${code("main.ts")} in ${code("src/entry.ts")}, in place of your own app: ${code(`import "./ui/uicontext/components/templates/${dir}/main.ts"`)}. It starts the app with ${code("createApp")}. Inside an app that already routes, render ${code(entry)} instead. It brings its own router.`,
		].join("\n\n"),
		["## Screens", screens.map((screen) => `- **${screen.title}** (${code(screen.path)}): ${screen.description}`).join("\n")],
		["## Where your backend plugs in",
			`Pages never call a backend. They read through the queries in ${code("queries/")} and write through Commands. Both go through the ${code(backend.service)} service. Implement it in ${code(backend.file)}, then change one line:`,
			fence(`export const ${backend.service}Live = ${backend.service}.sample\n// becomes your Layer, such as\nexport const ${backend.service}Live = Layer.effect(${backend.service}, makeHttp${backend.service})`),
			`To turn on sign-in, add ${code("auth: true")} in ${code("main.ts")} once your backend serves the session routes.`,
			...(slug === workedExample ? [] : [`For a worked example, a server and a typed client, see “Your own backend” in ${mdLink(starters[workedExample]?.title ?? workedExample, `/blocks/${workedExample}`)}.`])],
		own === undefined ? null : ["## Your own backend",
			own.intro,
			...(own.depends.length === 0 ? [] : [own.depends.map((part) => `- **${part.name}** (${code(part.file)}): ${part.says}`).join("\n")]),
			...(own.steps ?? []).flatMap((step) => [`### ${step.title}`, step.says, step.source === undefined ? `In ${code(step.file)}:` : null, fence(step.code, "ts", step.source === undefined ? undefined : step.file, step.source)]).filter((part) => part !== null),
			...own.after].join("\n\n"),
		["## What to delete", remove.map((line) => `- ${line}`).join("\n"),
			`TypeScript flags any link left behind. The sample data is in ${code(backend.sample)}; the agent tools are in ${code("agent.ts")}.`],
		pieces.length === 0 ? null : ["## Pieces", "The components its files import. Each installs with the template.",
			pieces.map(itemLine).join("\n")],
		["## Structure", `The template’s folder and the shared template files. Read any of them at ${repository}/tree/main/${templateSource(dir, "")}`, fence(fileTree(dir), "text")],
	)
}

const blocksTwin = () => {
	const page = pageAt("/blocks")
	const line = (slug: string, title: string, description: string) => `- ${mdLink(title, `/blocks/${slug}`)}: ${description}`
	return doc(
		header("Blocks and app templates", page.description, page.path),
		["## App templates", "Whole apps with routes, sample data and agent tools.",
			Object.entries(starters).map(([slug, template]) => line(slug, template.title, template.description)).join("\n")],
		...Object.entries(blockCategories).map(([category, { title, intro }]) => [`## ${title}`, intro,
			Object.entries(blocks).filter(([, block]) => block.category === category).map(([slug, block]) => line(slug, block.title, block.description)).join("\n")].join("\n\n")),
	)
}

// —— Themes ——

const themeTwin = (name: ThemeName) => {
	const values = themeValues[name]
	const templates = Object.entries(templateThemes).filter(([slug, theme]) => theme === name && starters[slug] !== undefined)
	return doc(
		header(`${values.label} theme`, values.summary, `/themes/${name}`),
		templates.length === 0 ? "Every template can wear it." : `Templates that start in it: ${templates.map(([slug]) => mdLink(starters[slug]!.title, `/blocks/${slug}`)).join(", ")}.`,
		`${values.scheme === "system" ? "It follows the reader’s light or dark setting" : `It starts ${values.scheme}`}. Its sans-serif font is ${values.family.sans.split(",")[0]!.replaceAll("\"", "")}.`,
		`## Use ${values.label}`,
		"Apply the StyleX themes to your app’s root, or copy the roles as CSS variables or JSON for anything else.",
		"### StyleX", fence(styleXUsage(name)),
		"### CSS variables", fence(cssVariables(values), "css"),
		"### Tokens (JSON)", fence(tokensJson(values), "json"),
		["## Other themes", themeNames.filter((other) => other !== name).map((other) => `- ${mdLink(themeValues[other].label, `/themes/${other}`)}: ${themeValues[other].summary}`).join("\n")],
		`Make your own in the ${mdLink("theme editor", "/themes/editor")}.`,
	)
}

const themesTwin = () => {
	const page = pageAt("/themes")
	return doc(
		header("Themes", page.description, page.path),
		themeNames.map((name) => `- ${mdLink(themeValues[name].label, `/themes/${name}`)}: ${themeValues[name].summary}`).join("\n"),
		`Or start from one and make your own in the ${mdLink("theme editor", "/themes/editor")}.`,
		"## Install",
		"The tokens and themes:",
		install("themes"),
		"A sheet that shows a theme, as on these pages:",
		install("theme-spec"),
	)
}

const editorTwin = () => {
	const page = pageAt("/themes/editor")
	return doc(
		header("Theme editor", page.description, page.path),
		"The editor is an interactive page: open it in a browser. It exports a StyleX theme file and a registry item you install with the CLI.",
		["## Start from a design language", themeNames.map((name) => `- ${mdLink(themeValues[name].label, `/themes/${name}`)}`).join("\n")],
	)
}

// —— Home ——

const homeTwin = () =>
	doc(
		[`# ${siteName}`, `> ${siteDescription}`, `Page: ${absolute("/")}`].join("\n\n"),
		`Every component and block is source you own: the shadcn CLI copies it into your app. Source: ${repository}`,
		install("button"),
		["## Start here", [
			`- ${mdLink("Introduction", "/docs")}`,
			`- ${mdLink("Installation", "/docs/installation")}`,
			`- ${mdLink("Components", "/docs/components")}`,
			`- ${mdLink("Blocks and app templates", "/blocks")}`,
			`- ${mdLink("Themes", "/themes")}`,
			`- [llms.txt](${absolute("/llms.txt")}): every page’s Markdown, listed`,
		].join("\n")],
	)

// —— Every twin ——

/** The Markdown twin at `path` (`/docs/components/button.md`), or undefined when there is none. */
export const twinAt = async (path: string): Promise<string | undefined> => {
	if (!path.endsWith(".md")) return undefined
	const page = path === "/index.md" ? "/" : path.slice(0, -".md".length)
	if (twinPath(page) !== path) return undefined
	const segments = page.split("/").slice(1)
	const guide = guides.find((candidate) => candidate.path === page)
	if (guide !== undefined) return guideTwin(guide)
	switch (page) {
		case "/": return homeTwin()
		case "/docs/ai-interfaces": return aiInterfacesTwin()
		case "/quality": return qualityTwin()
		case "/docs/components": return componentsTwin()
		case "/blocks": return blocksTwin()
		case "/themes": return themesTwin()
		case "/themes/editor": return editorTwin()
	}
	const [first, second, third] = segments
	if (first === "docs" && second === "components" && third !== undefined) {
		const item = componentOf(third)
		return item === undefined ? undefined : componentTwin(item)
	}
	if (first === "blocks" && second !== undefined) {
		if (Object.hasOwn(starters, second)) return templateTwin(second)
		if (Object.hasOwn(blocks, second)) return blockTwin(second as keyof typeof blocks)
	}
	if (first === "themes" && second !== undefined && (themeNames as ReadonlyArray<string>).includes(second)) return themeTwin(second as ThemeName)
	return undefined
}

/**
 * The parts `/llms-full.txt` splits into once it grows past what an agent reads in one go: the docs,
 * then one per component group, the templates, and one per group of blocks. Each page is in one part.
 */
const fullParts: ReadonlyArray<{ readonly file: string; readonly title: string; readonly pages: ReadonlySet<string> }> = [
	{ file: "/llms-full-docs.txt", title: "Docs, indexes and themes", pages: new Set(["/", "/docs", "/docs/installation", "/docs/updating", "/docs/ai-interfaces", "/docs/agents", "/docs/testing", ...itemGuidePages.map(({ path }) => path), "/quality", "/docs/components", "/blocks", "/themes", "/themes/editor", ...themeNames.map((name) => `/themes/${name}`)]) },
	...categories.map(({ id, title, items }) => ({ file: `/llms-full-components-${id}.txt`, title: `Components: ${title}`, pages: new Set(items.map(({ slug }) => `/docs/components/${slug}`)) })),
	{ file: "/llms-full-apps.txt", title: "App templates", pages: new Set(Object.keys(starters).map((slug) => `/blocks/${slug}`)) },
	...Object.entries(blockCategories).map(([category, { title }]) => ({
		file: `/llms-full-blocks-${category}.txt`,
		title: `Blocks: ${title}`,
		pages: new Set(Object.entries(blocks).filter(([, block]) => block.category === category).map(([slug]) => `/blocks/${slug}`)),
	})),
]

/** The text files beside the twins: the index, the full docs and their parts. */
export const llmsPaths: ReadonlyArray<string> = ["/llms.txt", "/llms-full.txt", ...fullParts.map((part) => part.file)]

/** Past this, `/llms-full.txt` splits into parts. */
export const fullLimit = 1_500_000

const bytes = (text: string) => new TextEncoder().encode(text).length
/** A file size to read: "240 KB", "1.6 MB". */
const size = (length: number) => (length < 1e6 ? `${Math.max(1, Math.round(length / 1e3))} KB` : `${(length / 1e6).toFixed(1)} MB`)

/** Every twin, then `/llms.txt` and the full files: the build writes each at its path. */
export const twinFiles = async (): Promise<ReadonlyMap<string, string>> => {
	const files = new Map<string, string>()
	for (const path of twinPaths) {
		const text = await twinAt(path)
		if (text !== undefined) files.set(path, text)
	}
	const concat = (paths: ReadonlyArray<string>, title: string) =>
		`${[`# ${siteName}: ${title}`, `> Pages’ Markdown twins, one after another, between rules. The index is ${absolute("/llms.txt")}.`, ...paths.map((path) => files.get(path)?.trimEnd() ?? "")].join("\n\n---\n\n")}\n`
	const all = [...files.keys()]
	const full = concat(all, "full docs")
	const split = bytes(full) > fullLimit
	const parts = split ? fullParts.map((part) => ({ ...part, text: concat(all.filter((path) => part.pages.has(twinPathPage(path))), part.title) })) : []
	files.set("/llms.txt", llmsTxt(parts.map(({ file, title, text }) => ({ file, title, size: bytes(text) })), split ? undefined : bytes(full)))
	if (split) {
		for (const part of parts) files.set(part.file, part.text)
		// the conventional address still answers, with the parts to read
		files.set("/llms-full.txt", doc(`# ${siteName}: full docs`, `> The full docs are ${size(bytes(full))}, so they come in parts. Read the one you need:`,
			parts.map(({ file, title, text }) => `- [${title}](${absolute(file)}): ${size(bytes(text))}`).join("\n")))
	} else {
		files.set("/llms-full.txt", full)
	}
	return files
}

/** A twin's page path: "/docs/components/button.md" → "/docs/components/button". */
const twinPathPage = (twin: string) => (twin === "/index.md" ? "/" : twin.slice(0, -".md".length))

/** The index of every twin (https://llmstxt.org). */
const llmsTxt = (parts: ReadonlyArray<{ readonly file: string; readonly title: string; readonly size: number }>, fullSize: number | undefined) => {
	const link = (title: string, path: string, description: string) => `- ${mdLink(title, path)}: ${description}`
	return doc(
		`# ${siteName}`,
		`> ${siteDescription}`,
		`Every component and block is source you own: ${code(installCommandFor("npm", "<name>"))} copies it into your app. Source: ${repository}`,
		"Every page has a Markdown twin: add `.md` to its address. The links below point at the twins.",
		`Coding agents can also search the catalog and read each piece's API and example through the MCP server at ${mcpUrl}${mcpPackagePublished ? ", or locally with \`npx -y uicontext-mcp\`" : ""}.`,
		["## Full docs", fullSize === undefined
			? parts.map(({ file, title, size: length }) => `- [${title}](${absolute(file)}): ${size(length)}`).join("\n")
			: `- [llms-full.txt](${absolute("/llms-full.txt")}): every twin in one file, ${size(fullSize)}`],
		["## Docs", [
			link("Overview", "/", "What UiContext is, and where to start."),
			link("Introduction", "/docs", pageAt("/docs").description),
			link("Installation", "/docs/installation", pageAt("/docs/installation").description),
			link("Updating", "/docs/updating", pageAt("/docs/updating").description),
			link("Build AI interfaces", "/docs/ai-interfaces", pageAt("/docs/ai-interfaces").description),
			link("Use with coding agents", "/docs/agents", pageAt("/docs/agents").description),
			link("Testing", "/docs/testing", pageAt("/docs/testing").description),
			...itemGuidePages.map(({ path, title, description }) => link(title, path, description)),
			link("Quality", "/quality", pageAt("/quality").description),
			link("Components", "/docs/components", pageAt("/docs/components").description),
			link("Blocks", "/blocks", pageAt("/blocks").description),
			link("Themes", "/themes", pageAt("/themes").description),
			link("Theme editor", "/themes/editor", pageAt("/themes/editor").description),
		].join("\n")],
		["## Themes", themeNames.map((name) => link(themeValues[name].label, `/themes/${name}`, themeValues[name].summary)).join("\n")],
		...categories.map(({ title, items }) => [`## Components: ${title}`, items.filter((item) => !Object.hasOwn(itemGuides, item.slug)).map((item) => link(item.title, `/docs/components/${item.slug}`, item.description)).join("\n")].join("\n\n")),
		["## App templates", Object.entries(starters).map(([slug, template]) => link(template.title, `/blocks/${slug}`, template.description)).join("\n")],
		["## Blocks", Object.entries(blocks).map(([slug, block]) => link(block.title, `/blocks/${slug}`, block.description)).join("\n")],
	)
}
