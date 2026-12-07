import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { AppShell } from "../../src/AppShell.ts"
import { sx } from "../../src/Sx.ts"
import { Button, inkPrimary } from "../../src/Button.ts"
import { color, density } from "../../src/tokens.stylex.ts"
import { find, mount, until } from "./harness.ts"

// A theme set on an element inside the page, not on its root, reaches the pieces whose own variables
// default to a token: the primary button's fill and the shell's sidebar width.

const violet = stylex.createTheme(color, { accent: "rgb(124, 58, 237)", accentFg: "rgb(255, 255, 255)" })
const roomy = stylex.createTheme(density, { sidebar: "300px" })

const Host = Html.component({
	name: "ScopedThemeHost",
	props: Schema.Struct({ ink: Schema.Boolean, sidebarWidth: Schema.optional(Schema.Number) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: {},
	view: (h) =>
		h.div.attrs(sx(violet, roomy, h.props.ink && inkPrimary)).attr("style", "height: 100%").children(
			AppShell(h, {
				onEmit: () => undefined,
				props: { label: "Workspace", ...(h.props.sidebarWidth === undefined ? {} : { sidebarWidth: h.props.sidebarWidth }) },
				slots: { sidebar: h.p.children("Inbox"), main: Button(h, { tone: "primary" }).attr("data-primary", "").children("Save") },
			}),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const fill = (element: Element) => getComputedStyle(element).backgroundColor
const width = (element: Element) => element.getBoundingClientRect().width

describe("a theme below the page's root", () => {
	it("colors the primary button and sizes the sidebar", async () => {
		const mounted = mount(Host, { ink: false }, { width: 1000, height: 500 })
		dispose = mounted.dispose
		const button = await find(mounted.root, "[data-primary]")
		const sidebar = await find(mounted.root, '[data-shell-region="sidebar"]')
		await until(() => width(sidebar) === 304, "the theme's sidebar width")
		await until(() => fill(button) === "rgb(124, 58, 237)", "the theme's accent on the button")
	})

	it("still lets inkPrimary and a set width win", async () => {
		const mounted = mount(Host, { ink: true, sidebarWidth: 280 }, { width: 1000, height: 500 })
		dispose = mounted.dispose
		const button = await find(mounted.root, "[data-primary]")
		const sidebar = await find(mounted.root, '[data-shell-region="sidebar"]')
		await until(() => width(sidebar) === 280, "the set sidebar width")
		// inkPrimary fills with the text color, as the theme has it there
		const probe = document.createElement("i")
		probe.style.backgroundColor = color.fg
		button.parentElement!.append(probe)
		await until(() => fill(button) === fill(probe), "ink on the button")
		expect(fill(button)).not.toBe("rgb(124, 58, 237)")
	})
})
