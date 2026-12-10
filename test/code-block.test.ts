import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { CodeBlock, shownCode } from "../src/CodeBlock.ts"
import { PlatformSteps } from "../www/src/examples/code-block/platforms.ts"
import { run, ssr, textOf } from "./kit-harness.ts"

// Code blocks with a tab per platform: the tab showing is the code you copy, and one pick can
// switch every block on a page.

const tabs = [
	{ label: "macOS", code: "brew install relay" },
	{ label: "Windows", code: "winget install Relay", language: "text" },
]

const tabsOf = <A, B, C, D>(root: TestHost.TestRoot<A, B, C, D>) => root.all(Locator.attr("role", "tab")).map((n) => [Locator.textOf(n), n.attrs?.["aria-selected"]])
const copyName = <A, B, C, D>(root: TestHost.TestRoot<A, B, C, D>) => root.all(Locator.attr("aria-label")).map((n) => n.attrs?.["aria-label"]).find((name) => String(name).startsWith("Copy"))

describe("code block tabs", () => {
	it("shows the picked tab's code, else the first tab's, else its own", () => {
		expect(shownCode({ tabs }, null)).toEqual({ code: "brew install relay", language: "ts", tab: "macOS" })
		expect(shownCode({ tabs, language: "sh" }, "Windows")).toEqual({ code: "winget install Relay", language: "text", tab: "Windows" })
		// the page's choice wins over the block's own
		expect(shownCode({ tabs, tab: "macOS" }, "Windows").tab).toBe("macOS")
		// a tab the block doesn't have falls back to the first
		expect(shownCode({ tabs, tab: "Linux" }, null).tab).toBe("macOS")
		expect(shownCode({ code: "ls", language: "sh" }, null)).toEqual({ code: "ls", language: "sh", tab: null })
	})

	it("draws a tab list named for the code, and Copy names the tab", async () => {
		const html = await ssr(CodeBlock, { language: "sh", tabs })
		expect(html).toContain('role="tablist"')
		expect(html).toContain('aria-label="Command"')
		expect(html).toContain("Copy command (macOS)")
		expect(textOf(html)).toContain("brew install relay")
		expect(textOf(html)).not.toContain("winget")
	})

	it("switches the code and what Copy takes when a tab is clicked", () =>
		run(
			Effect.gen(function* () {
				const Harness = Html.component({ name: "TabsHarness", model: Schema.Struct({}), message: Schema.Never }).make({
					init: () => ({}),
					update: ($) => $.model,
					view: (h) => CodeBlock(h, { props: { language: "sh", tabs } }),
				})
				const root = yield* TestHost.mount(Harness, {})
				yield* TestHost.settle
				expect(tabsOf(root)).toEqual([["macOS", "true"], ["Windows", "false"]])
				Locator.fire(root.get(Locator.text("Windows")), "click")
				yield* TestHost.settle
				expect(tabsOf(root)).toEqual([["macOS", "false"], ["Windows", "true"]])
				expect(root.text()).toContain("winget install Relay")
				expect(root.text()).not.toContain("brew install")
				expect(copyName(root)).toBe("Copy command (Windows)")
			}),
		))

	it("follows the page's pick, so every block switches together", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(PlatformSteps, {})
				yield* TestHost.settle
				expect(root.text()).toContain("brew install")
				expect(root.text()).toContain("relay start --config ~/.relay")
				Locator.fire(root.all(Locator.text("Linux"))[0]!, "click")
				yield* TestHost.settle
				expect(root.text()).toContain("get.fernhill.example")
				expect(root.text()).toContain("systemctl enable")
				expect(tabsOf(root).filter(([, selected]) => selected === "true").map(([label]) => label)).toEqual(["Linux", "Linux"])
			}),
		))
})
