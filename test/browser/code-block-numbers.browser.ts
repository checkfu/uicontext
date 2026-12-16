import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { CodeBlock } from "../../src/CodeBlock.ts"
import { find, mount, until } from "./harness.ts"

const code = Array.from({ length: 120 }, (_, i) => `const line${i + 1} = ${i + 1}`).join("\n")

const Host = Html.component({
	name: "CodeBlockNumbers",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => CodeBlock(h, { key: "code", props: { code, language: "ts", lineNumbers: true, fold: 0 } }),
})

let dispose = async () => {}
afterEach(() => dispose())

it("keeps the code in one column past line 9 and line 99", async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	await find(mounted.root, '[data-line="120"]')
	const codeStart = (line: number) => mounted.root.querySelector(`[data-line="${line}"]`)!.children[1]!.getBoundingClientRect().left
	await until(() => codeStart(1) > 0, "the lines laid out")
	expect(codeStart(10)).toBeCloseTo(codeStart(1), 0)
	expect(codeStart(120)).toBeCloseTo(codeStart(1), 0)
})
