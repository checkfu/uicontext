import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve, sep } from "node:path"
import { describe, expect, it } from "vitest"

// The seam a product's backend plugs into. A page or a component takes its template's backend
// through a service, whose Layer it installs (`<Service>Live`, the reference backend's), and
// through the queries over that service. It reaches nothing else in services/ (seed data,
// fixtures and in-memory state are the reference backend's own), and no file of another template.
// What may be imported from services/ is listed per template; a query only reads its service, so
// every module in queries/ may.

const root = resolve(import.meta.dirname, "../..")
const templates = join(root, "src/templates")

/** The modules under services/ a page may import, by template: each defines a service or a Command a product gives its own Layer, and holds the reference answer to it. */
const reProvided: Readonly<Record<string, ReadonlyArray<string>>> = {
	"agent-studio": ["services/Workspaces.ts"],
	"ai-chat": ["services/Chats.ts"],
	"analytics": ["services/Analytics.ts"],
	"automation-builder": ["services/Workflows.ts"],
	"bot-console": ["services/Bots.ts"],
	"design-tool": ["services/Design.ts", "services/DesignAgent.ts", "services/Imagery.ts"],
	"doc-workspace": ["services/Docs.ts", "services/Files.ts"],
	"email": ["services/Mail.ts"],
	"issue-tracker": ["services/Issues.ts"],
	"saas-dashboard": ["services/Dashboard.ts"],
	"scheduling": ["services/Scheduling.ts"],
	"shop": ["services/Shop.ts"],
	"tables": ["services/Base.ts"],
	"team-chat": ["services/Chat.ts", "services/ChannelAi.ts", "services/Push.ts"],
	"whiteboard": ["services/Boards.ts"],
	"work": ["services/Work.ts"],
}

/**
 * What still reaches past the seam, each with a path from a page or a component. The list only
 * gets shorter: a new reach fails the test below, and a reach moved off the page must leave it.
 */
const stillReaching: ReadonlyArray<string> = [
	// the sample's assistant, the person and its prompt suggestions
	"ai-chat/pages/chats/ChatPage.ts → ai-chat/services/seed.ts",
	// the sample's prompt suggestions
	"bot-console/pages/new/NewBotPage.ts → bot-console/services/seed.ts",
	// the sample's person and its AI teammate, who the Ask panel speaks as
	"team-chat/components/AskPanel.ts → team-chat/ask.ts → team-chat/services/seed.ts",
]

const folders = readdirSync(templates, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name !== "shared").map((entry) => entry.name).sort()
const slashed = (path: string) => path.split(sep).join("/")

/** Every TypeScript file under `dir`, in a stable order; none when there is no such folder. */
const filesUnder = (dir: string): ReadonlyArray<string> =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name)
		return entry.isDirectory() ? filesUnder(path) : entry.name.endsWith(".ts") ? [path] : []
	}).sort()

/** A file's imports, type-only ones included, and its dynamic ones: a type from another template's file is a link too. */
const importsOf = (source: string): ReadonlyArray<string> => {
	const out: Array<string> = []
	const pattern = /(?:^|[;{}\n])\s*(?:import|export)\s+(?:[^"';]*?\s+from\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']/gu
	for (const match of source.matchAll(pattern)) {
		const spec = match[1] ?? match[2]
		if (spec !== undefined) out.push(spec)
	}
	return out
}

const resolveFile = (from: string, spec: string): string | null => {
	const base = resolve(dirname(from), spec)
	for (const candidate of [base, `${base}.ts`, join(base, "index.ts")]) {
		if (candidate.endsWith(".ts") && existsSync(candidate)) return candidate
	}
	return null
}

/**
 * Every way a file under a template's pages/ or components/ reaches past the seam, each as a path
 * under src/templates from there: into another template, or into a module of services/ that isn't
 * re-provided.
 */
const reachesFrom = (template: string): ReadonlyArray<string> => {
	const own = join(templates, template)
	const seen = new Set<string>()
	const out: Array<string> = []
	const walk = (file: string, trail: ReadonlyArray<string>) => {
		if (seen.has(file)) return
		seen.add(file)
		for (const spec of importsOf(readFileSync(file, "utf8"))) {
			if (!spec.startsWith(".")) continue
			const next = resolveFile(file, spec)
			// the kit's own files are everyone's
			if (next === null || relative(templates, next).startsWith("..")) continue
			const [target] = relative(templates, next).split(sep)
			const other = target !== template && target !== "shared"
			const service = next.startsWith(`${own}${sep}services${sep}`)
			if (other || (service && !(reProvided[template] ?? []).includes(slashed(relative(own, next))))) {
				out.push([...trail, next].map((file) => slashed(relative(templates, file))).join(" → "))
				continue
			}
			// a service's own files are the backend's; everything else a page leads to is walked
			if (!service) walk(next, [...trail, next])
		}
	}
	for (const dir of ["pages", "components"]) {
		const folder = join(own, dir)
		if (existsSync(folder)) for (const file of filesUnder(folder)) walk(file, [file])
	}
	return out
}

const reaches = folders.flatMap(reachesFrom)

describe("template backend seam", () => {
	it("lists, per template, only modules under services/ that define a service or a Command", () => {
		expect(Object.keys(reProvided).filter((template) => !folders.includes(template)), "a template that is gone").toEqual([])
		for (const [template, modules] of Object.entries(reProvided)) {
			expect(existsSync(join(templates, template, "services")), `${template}/services/`).toBe(true)
			for (const module of modules) {
				expect(readFileSync(join(templates, template, module), "utf8"), `${template}/${module}`).toMatch(/^export class \w+ extends (?:Context|Command)\.Service/mu)
			}
		}
	})

	it("is crossed only where the reaches still listed cross it", () => {
		expect(reaches.filter((reach) => !stillReaching.includes(reach)), "a new reach past the seam").toEqual([])
	})

	it.each(stillReaching)("is still crossed at %s", (reach) => {
		expect(reaches, "this reach is gone: take it off the list").toContain(reach)
	})
})
