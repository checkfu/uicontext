import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it, vi } from "vitest"
import { clipboardLayer } from "../../src/Clipboard.ts"
import { CopyButton } from "../../src/CopyButton.ts"
import { find, mount } from "./harness.ts"

// CopyButton brings the browser's clipboard, and gives way to one provided above it.

const Host = Html.component({ name: "CopyButtonHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => CopyButton(h, { props: { value: "npx uicontext add button", label: "Copy" } }),
})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	vi.restoreAllMocks()
})

it("writes to the browser's clipboard", async () => {
	const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue()
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	;(await find(mounted.root, "button")).click()
	await expect.poll(() => write.mock.calls).toEqual([["npx uicontext add button"]])
	await expect.poll(() => mounted.root.querySelector("[role=status]")?.textContent).toBe("Copied")
})

it("writes to a clipboard provided above it instead", async () => {
	const browser = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue()
	const written: Array<string> = []
	const mounted = mount(Component.provide(Host, clipboardLayer((text) => { written.push(text) })), {})
	dispose = mounted.dispose
	;(await find(mounted.root, "button")).click()
	await expect.poll(() => written).toEqual(["npx uicontext add button"])
	expect(browser).not.toHaveBeenCalled()
})
