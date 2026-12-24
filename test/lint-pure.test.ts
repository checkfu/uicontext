import { ESLint } from "eslint"
import { describe, expect, it } from "vitest"

// init, update and view stay pure: the clock, chance, the network and storage belong in a Command.

const eslint = new ESLint({ cwd: new URL("..", import.meta.url).pathname })
const lines = async (code: ReadonlyArray<string>, file: string) => {
	const [result] = await eslint.lintText(code.join("\n"), { filePath: new URL(`../${file}`, import.meta.url).pathname })
	return (result?.messages ?? []).filter((m) => m.ruleId === "no-restricted-syntax" && m.message.includes("in init, update or view")).map((m) => m.line)
}

describe("pure lint", () => {
	it.each(["src/Sample.ts", "src/native/Sample.ts", "src/templates/work/Sample.ts", "www/src/examples/sample/demo.ts"])("flags I/O in init, update and view of %s", async (file) => {
		const code = [
			"export const Sample = component.make({",
			'	init: () => ({ kept: localStorage.getItem("k"), at: Date.now() }),',
			"	update: {",
			"		Added: ($: any) => $.evolve({ id: Math.random() }),",
			"		Named: ($: any) => $.evolve({ id: crypto.randomUUID() }),",
			'		Saved: ($: any) => { void fetch("/save"); return $.model },',
			'		Kept: ($: any) => { window.sessionStorage.setItem("k", "1"); return $.model },',
			"	},",
			"	view: (h: any) => h.p.children(new Date().toISOString()),",
			"})",
		]
		expect(await lines(code, file)).toEqual([2, 2, 4, 5, 6, 7, 9])
	}, 60_000)

	it("leaves Commands, Subscriptions, given dates and names alone", async () => {
		const code = [
			'const Save = Command.make("Save", {}, () => Effect.sync(() => localStorage.setItem("at", String(Date.now()))))',
			"export const Sample = component.make({",
			"	update: { Saved: ($: any) => $.run(Save.make()) },",
			'	subscriptions: () => [Subscription.make("tick", Stream.map(tick, () => Date.now()))],',
			"	view: (h: any, model: any) => h.p.children(new Date(model.at).toISOString(), model.fetch(), model.localStorage),",
			"})",
		]
		expect(await lines(code, "src/Sample.ts")).toEqual([])
	}, 60_000)
})
