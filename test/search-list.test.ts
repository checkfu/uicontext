import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { SearchList, searchListMatches } from "../src/SearchList.ts"
import { run, ssr, textOf } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

const items = [
	{ value: "a", key: "ENG-1", label: "Fix the login page", detail: "Open" },
	{ value: "b", key: "ENG-2", label: "Add dark mode", detail: "Done" },
	{ value: "c", key: "ENG-3", label: "Retire the old importer", disabled: true },
]

describe("SearchList", () => {
	it("matches on the key, the label and the detail", () => {
		expect(searchListMatches(items, "eng-2").map((i) => i.value)).toEqual(["b"])
		expect(searchListMatches(items, "LOGIN").map((i) => i.value)).toEqual(["a"])
		expect(searchListMatches(items, "done").map((i) => i.value)).toEqual(["b"])
		expect(searchListMatches(items, "  ").length).toBe(3)
	})

	it("draws a combobox over a listbox of options", async () => {
		const html = await ssr(SearchList, { label: "Find an issue", items })
		expect(html).toContain('role="combobox"')
		expect(html).toContain('role="listbox"')
		expect(html.match(/role="option"/g)?.length).toBe(3)
		expect(textOf(html)).toContain("ENG-1 Fix the login page Open")
	})

	it("lets an agent filter and pick, and refuses a disabled item", () =>
		run(Effect.gen(function* () {
			const page = yield* withAgent(SearchList, { label: "Find an issue", items, agentId: "find" }, { allow: ["SearchList.*"] })
			const before = yield* page.snapshot("find")
			expect(before.state).toMatchObject({ query: "", shown: 3 })
			yield* page.act([{ id: "find", action: "Typed", input: { query: "dark" } }])
			expect((yield* page.snapshot("find")).state).toMatchObject({ query: "dark", shown: 1 })
			const refused = yield* page.act([{ id: "find", action: "Picked", input: { value: "c" } }])
			expect(JSON.stringify(refused)).toContain("isn't in the list")
		})))
})
