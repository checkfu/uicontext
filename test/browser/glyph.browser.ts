import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { page } from "vitest/browser"
import { Bars, Ring } from "../../src/Glyph.ts"
import { sx } from "../../src/Sx.ts"
import { color } from "../../src/tokens.stylex.ts"
import { mount, until } from "./harness.ts"

// A ring or bars coloured by a theme token draw in that token's colour, not black: SVG
// presentation attributes can't read `var(--x)`, so the colour has to go through `style`.
const ACCENT = "rgb(124, 58, 237)"
const FG = "rgb(20, 120, 80)"
const theme = stylex.createTheme(color, { accent: ACCENT, fg: FG })

const Host = Html.component({ name: "GlyphTokenHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: {},
	view: (h) =>
		h.div.attrs(sx(theme)).children(
			Ring(h, { _tag: "Ring", color: color.accent, progress: 1, mark: "check", label: "Done" }),
			Ring(h, { _tag: "Ring", color: color.accent, progress: 0.5, label: "Half" }),
			Bars(h, { _tag: "Bars", level: 3, label: "Urgent" }),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const parts = (name: string, tag: string) => [...page.getByRole("img", { name, exact: true }).element().querySelectorAll(tag)]

it("draws rings and bars in their theme's token colours", async () => {
	dispose = mount(Host, {}).dispose
	await expect.element(page.getByRole("img", { name: "Done", exact: true })).toBeVisible()
	const [done] = parts("Done", "circle")
	await until(() => getComputedStyle(done!).fill === ACCENT, "the accent on a full ring")
	for (const circle of parts("Half", "circle")) expect(getComputedStyle(circle).stroke).toBe(ACCENT)
	for (const rect of parts("Urgent", "rect")) expect(getComputedStyle(rect).fill).toBe(FG)
	// some engines resolve `var()` in the attribute and some don't, so none may carry one
	for (const element of document.querySelectorAll("svg[role=img] *"))
		for (const name of ["fill", "stroke"]) expect(element.getAttribute(name) ?? "").not.toContain("var(")
})
