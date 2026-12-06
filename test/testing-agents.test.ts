import { describe, expect, it } from "vitest"
import { TestHost } from "effect/ui/testing"
import { Effect } from "effect"
import { Picker } from "../src/Picker.ts"
import { SearchList } from "../src/SearchList.ts"
import { testAgents } from "../src/testing/Agents.ts"
import { run } from "./kit-harness.ts"

const items = [
	{ value: "a", key: "ENG-1", label: "Fix the login page" },
	{ value: "b", key: "ENG-2", label: "Add dark mode" },
]

describe("testAgents", () => {
	it("reads and works a mounted piece through its contract, on TestHost", () =>
		run(Effect.gen(function* () {
			const agents = testAgents()
			yield* TestHost.mount(SearchList, { label: "Find an issue", items, agentId: "find" }).pipe(Effect.provide(agents.layer))
			yield* TestHost.settle
			expect(agents.list()).toEqual([{ id: "find", component: "SearchList", label: "Find an issue" }])
			const find = agents.piece("find")
			expect(yield* find.actions).toEqual(["Typed", "Picked"])
			expect(yield* find.act("Typed", { query: "dark" })).toMatchObject({ query: "dark", shown: 1 })
			expect((yield* find.choices).map((c) => c.value)).toEqual(["b"])
		})))

	it("finds a piece by component and label, and says what's mounted when an id is wrong", () =>
		run(Effect.gen(function* () {
			const agents = testAgents({ timeout: 50 })
			const options = [{ value: "todo", label: "Todo", glyph: { _tag: "Ring" as const, color: "gray", progress: 0, label: "Todo" } }, { value: "done", label: "Done", glyph: { _tag: "Ring" as const, color: "green", progress: 1, label: "Done" } }]
			yield* TestHost.mount(Picker, { name: "Status", options, selected: "todo", empty: options[0] }).pipe(Effect.provide(agents.layer))
			yield* TestHost.settle
			expect(yield* agents.find("Picker", "Status").snapshot).toEqual({ value: "todo", label: "Todo" })
			const error = yield* Effect.flip(agents.piece("nope").snapshot)
			expect(error.message).toContain("Mounted: picker:Status")
		})))
})
