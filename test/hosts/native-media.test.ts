import * as Native from "@effect/ui-native/Native"
import { Locator, Scene } from "effect/ui/testing"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { FrameIconName } from "../../src/AppFrame.ts"
import { Button } from "../../src/native/Button.ts"
import { Icon, type IconName, iconPaths, PathIcon } from "../../src/native/Icon.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import { role, styleOf } from "./native.ts"

// Icons and media on a phone: the browser's icons by the same names and paths, drawn by native SVG
// views, hidden from screen readers unless named, and inked by the theme.

const sameNames = <T extends true>(_: T) => _
sameNames<[IconName] extends [FrameIconName] ? ([FrameIconName] extends [IconName] ? true : false) : false>(true)

const Screen = Native.component({
	name: "Screen",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: UiSchema.TaggedEnum({ Noop: {} }),
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) =>
		h.view.children(
			Icon(h, "check", { testID: "check" }),
			Icon(h, "trash", { size: 20, color: "#ff0000", label: "Delete", testID: "trash" }),
			PathIcon(h, "M4.4 7.2l1.8 1.8 3.4-3.6", { viewBox: 14, testID: "mark" }),
			Button(h, { label: "Add", iconOnly: true, icon: Icon(h, "plus") }),
		),
})

const light = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
const dark = themeFor({ name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
const pathOf = (s: ReturnType<typeof Scene.start>, id: string) => s.get(Locator.testId(id)).children?.find((n) => typeof n === "object" && n.tag === "svgPath") as Locator.Node

describe("native icons", () => {
	it("draws a named icon from the browser's path data, hidden and inked by the theme", () => {
		const s = Scene.start(Screen, {})
		const check = s.get(Locator.testId("check"))
		expect(check.tag).toBe("svgIcon")
		expect(styleOf(check)).toMatchObject({ width: 15, height: 15, vbWidth: 24, importantForAccessibility: "no-hide-descendants" })
		expect(styleOf(pathOf(s, "check"))).toMatchObject({ d: iconPaths.check, fill: "none", stroke: light.color.fg })
		expect(styleOf(pathOf(s, "check")).strokeWidth).toBeCloseTo(1.65)
	})

	it("a labelled icon is an image with a name; size, color and grid are options", () => {
		const s = Scene.start(Screen, {})
		s.expect(role("img", { name: "Delete" })).toExist()
		expect(styleOf(s.get(Locator.testId("trash")))).toMatchObject({ width: 20, bbWidth: 20 })
		expect(styleOf(pathOf(s, "trash")).stroke).toBe("#ff0000")
		expect(styleOf(s.get(Locator.testId("mark")))).toMatchObject({ vbWidth: 14, vbHeight: 14 })
	})

	it("sits in an icon-only button, which keeps the name", () => {
		const s = Scene.start(Screen, {})
		const add = s.get(role("button", { name: "Add" }))
		expect(add.children?.some((n) => typeof n === "object" && n.tag === "svgIcon")).toBe(true)
	})

	it("follows the scheme", () => {
		const s = Scene.start(Screen, {})
		s.shared(themeSource.owner, { name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
		expect(styleOf(pathOf(s, "check")).stroke).toBe(dark.color.fg)
	})
})
