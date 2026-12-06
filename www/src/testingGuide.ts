import type { Guide } from "./guides.ts"

// The Testing page's words, as data: the page renders it and its Markdown twin prints it.

const configExample = `import stylex from "@stylexjs/unplugin"
import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [stylex.vite({ devMode: "full", useCSSLayers: true, lightningcssOptions: { targets: {} } })],
  test: {
    include: ["src/**/*.test.ts"],
    browser: { enabled: true, provider: playwright(), headless: true, instances: [{ browser: "chromium" }] },
  },
})`

const browserExample = `import { afterEach, it } from "vitest"
import { userEvent } from "vitest/browser"
import { mount, type Mounted } from "./ui/uicontext/components/testing/Mount.ts"
import { TicketPage } from "./TicketPage.ts"
import "./base.css"

let app: Mounted
afterEach(() => app.unmount())

it("merges a ticket into the one picked", async () => {
  app = mount(TicketPage, { id: "4744" }, { user: userEvent })
  const ui = app.ui
  await ui.button("Merge").click()
  const merge = ui.dialog("Merge #4744 into another ticket")
  await merge.searchList("Find a ticket").pick("#4819")
  await merge.button("Merge into #4819").click()
  await ui.waitForText("Merged #4744 into #4819")
})`

const agentsExample = `import { TestHost } from "effect/ui/testing"
import { testAgents } from "./ui/uicontext/components/testing/Agents.ts"

it("sets an issue's status", () =>
  Effect.gen(function* () {
    const agents = testAgents()
    yield* TestHost.mount(IssuePage, { id: "ENG-12" }).pipe(Effect.provide(agents.layer))
    const status = agents.find("Picker", "Status")
    yield* status.act("PickedOption", { value: "done" })
    expect(yield* status.snapshot).toMatchObject({ value: "done" })
  }).pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise))`

export const testing: Guide = {
	path: "/docs/testing",
	title: "Testing",
	description: "Test your app the way people and agents use it: find pieces by role and name, or work them through their agent contracts.",
	trail: [{ href: "/docs", label: "Docs" }, { label: "Testing" }],
	sections: [
		{ id: "install", title: "Install", blocks: [
			{ words: "Two helpers for your own tests. They come with no test runner: use them from Vitest, in a browser or on Effect UI's `TestHost`." },
			{ install: "testing" },
		] },
		{ id: "setup", title: "Set up Vitest", blocks: [
			{ words: "The browser helpers run in Vitest's browser mode, with StyleX so pieces look as they do in the app." },
			{ command: "npm i -D vitest @vitest/browser-playwright playwright", label: "Copy the install command" },
			{ code: configExample, label: "vitest.config.ts", lang: "ts" },
			{ words: "`mount` puts a component on the test's page and gives back its `root`, a `ui` screen over the whole page, and `unmount`. Pass the services it needs from outside as `layer`." },
		] },
		{ id: "screen", title: "Page objects in a browser", blocks: [
			{ words: "`screen` finds the kit's pieces as a person does, by role and name, and works them as a person does. Pass your runner's user events so clicks and keys are real." },
			{ code: browserExample, label: "a browser test", lang: "ts" },
			{ words: "Every lookup waits for what it names and fails saying what it found instead. A name matches whole, or with a count after it: `\"Other\"` finds the Other 2 tab. Rows and options match on any text inside them." },
			{ terms: [
				["button, link", "by name; `click()`"],
				["field", "a text field, text area or select by its label; `fill()`, `value()`"],
				["checkbox", "a checkbox or switch; `checked()`, `set(on)`"],
				["tabs", "a tab list by label; `select()`, `selected()`, `names()`"],
				["table", "a table, grid or tree grid; `row(text)` with `click()`, `cell(column)`, `button(name)`, `checkbox()`"],
				["searchList", "a filter box over a list; `search()`, `options()`, `pick()`"],
				["menu", "the open menu; `items()`, `pick()`"],
				["dialog, region", "the same helpers, scoped to an open dialog or a labeled region"],
			] },
		] },
		{ id: "agents", title: "Through agent contracts", blocks: [
			{ words: "Most pieces describe what they show and what can be done to them, for agents. `testAgents` reads and acts through those contracts, so a test runs the piece's own checks and update without knowing its markup. It works on `TestHost` too, with no browser." },
			{ code: agentsExample, label: "a TestHost test", lang: "ts" },
			{ words: "`piece(id)` takes the contract's id, and `find(component, label)` the first piece of a kind. Each has `snapshot`, `choices`, `actions` and `act(action, input)`. A consequential action runs without asking: the test stands in for the person." },
		] },
	],
}
