import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { declaredContracts } from "../src/agent/Agent.ts"
import { type AllowList, allowList, unknownEntries } from "../src/agent/AgentPage.ts"
import { naming } from "./naming.ts"

// The kit's agent names, for checking allow lists as they're typed. src/agent/kitContracts.ts is
// written from the contracts the kit's modules declare; UPDATE=1 rewrites it.

const root = join(import.meta.dirname, "..")
const kitFile = join(root, "src/agent/kitContracts.ts")

const declares = /\bcontract(<[^\n]*>)?\(\{/

const modules = (dir: string): ReadonlyArray<string> =>
	readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
		const path = `${dir}/${entry.name}`
		if (entry.isDirectory()) return path === "src/templates" ? [] : modules(path)
		return entry.name.endsWith(".ts") && declares.test(readFileSync(join(root, path), "utf8")) ? [path] : []
	})

const templateModules = (dir: string): ReadonlyArray<string> =>
	readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
		const path = `${dir}/${entry.name}`
		if (entry.isDirectory()) return templateModules(path)
		return entry.name.endsWith(".ts") && declares.test(readFileSync(join(root, path), "utf8")) ? [path] : []
	})

const render = (contracts: ReadonlyMap<string, ReadonlyArray<string>>) =>
	[
		"// Written by test/agent-names.test.ts from the kit's agent contracts; UPDATE=1 rewrites it.",
		"",
		"/** Each kit component with an agent contract, and the names of its actions. */",
		"export interface KitContracts {",
		...[...contracts].sort(([a], [b]) => a.localeCompare(b)).map(([component, actions]) =>
			`\treadonly ${component}: ${actions.length === 0 ? "never" : [...actions].sort().map((a) => JSON.stringify(a)).join(" | ")}`),
		"}",
		"",
	].join("\n")

describe("agent names", () => {
	it("lists every kit contract and its actions in kitContracts.ts", async () => {
		await Promise.all(modules("src").map((path) => import(join(root, path))))
		const expected = render(declaredContracts())
		if (process.env["UPDATE"] === "1") writeFileSync(kitFile, expected)
		expect(readFileSync(kitFile, "utf8")).toBe(expected)
	}, 300_000)

	it("allows in every template only what its code declares", async () => {
		const templates = readdirSync(join(root, "src/templates"), { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== "shared").map((d) => d.name)
		await Promise.all(modules("src").map((path) => import(join(root, path))))
		const declaring = templates.flatMap((name) => templateModules(`src/templates/${name}`))
		await Promise.all(declaring.map((path) => import(join(root, path))))
		const dead: Record<string, ReadonlyArray<string>> = {}
		for (const name of templates) {
			const { allow } = (await import(join(root, `src/templates/${name}/agent.ts`))) as { readonly allow: AllowList }
			// stricter than the page's warning: every entry names a declared component and action
			const declared = declaredContracts()
			const unknown = allow.actions.filter((entry) => {
				const [component, action] = entry.split(".")
				const actions = declared.get(component!)
				return actions === undefined || (action !== undefined && action !== "*" && !actions.includes(action))
			})
			if (unknown.length > 0) dead[name] = unknown
		}
		expect(dead).toEqual({})
	}, 300_000)

	it("names every action, the kit's and the templates', as test/naming.ts says", async () => {
		await Promise.all(modules("src").map((path) => import(join(root, path))))
		const templates = readdirSync(join(root, "src/templates"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
		await Promise.all(templates.flatMap((name) => templateModules(`src/templates/${name}`)).map((path) => import(join(root, path))))
		const rows = naming.filter((row) => row.in === "actions")
		const off = [...declaredContracts()].flatMap(([component, actions]) =>
			actions.flatMap((action) => rows.filter((row) => row.not.some((re) => re.test(action))).map((row) => `${component}.${action} (write ${row.name})`)))
		expect(off).toEqual([])
	}, 300_000)

	it("names the closest declared name for an entry that matches nothing", () => {
		const contracts = new Map([["DataGrid", ["EditedCell", "SortedBy"]], ["Picker", ["PickedOption"]]])
		const allow = { actions: ["Table.*", "Pikcer.*", "DataGrid.EditedCel", "DataGrid.*", "Picker", "Crm.*"] }
		expect(unknownEntries(allow, contracts)).toEqual([
			{ entry: "Table.*", suggestion: "DataGrid.*" },
			{ entry: "Pikcer.*", suggestion: "Picker.*" },
			{ entry: "DataGrid.EditedCel", suggestion: "DataGrid.EditedCell" },
		])
	})

	it("takes a component no loaded code declares for one a page loads later, not a typo of a different name", () => {
		// a lazy file page declares LayerTree; the files home has only PageTree loaded
		expect(unknownEntries({ actions: ["LayerTree.*"] }, new Map([["PageTree", ["PickedPage"]]]))).toEqual([])
	})

	it("refuses a renamed component or a missing kit action as a type", () => {
		const ok = allowList({ actions: ["DataGrid.*", "Picker", "Crm.*", "Crm.Anything"] })
		// @ts-expect-error Table is now DataGrid
		const renamed = allowList({ actions: ["Table.*"] })
		// @ts-expect-error the Data Grid has no such action
		const missing = allowList({ actions: ["DataGrid.Nope"] })
		const dynamic: ReadonlyArray<string> = ["Table.*"]
		const loose = allowList({ actions: dynamic })
		expect([ok, renamed, missing, loose].length).toBe(4)
	})
})
