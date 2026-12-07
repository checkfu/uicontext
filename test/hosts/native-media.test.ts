import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play, Scene, Story, TestHost } from "effect/ui/testing"
import { Effect, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import type { FrameIconName } from "../../src/AppFrame.ts"
import { LightboxCoreMessage, LightboxEvents, LightboxLogic, type LightboxProps } from "../../src/Lightbox.core.ts"
import { Button } from "../../src/native/Button.ts"
import { Lightbox } from "../../src/native/Lightbox.ts"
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

// ---- Lightbox ---------------------------------------------------------------------------------------

const photos: LightboxProps = {
	label: "Photos of the flat",
	items: ["Kitchen", "Hall", "Bedroom"].map((alt, i) => ({ id: `p${i}`, src: `https://example.com/${i}.jpg`, alt, width: 1200, height: 900, ...(i === 0 ? { caption: "Morning light", credit: "Ana Ruiz" } : {}) })),
}

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
	effect.pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise)

describe("lightbox core", () => {
	it("opens a picture, goes round the ends, and zooms where it was pressed", () => {
		const s = Story.start(LightboxLogic, photos)
		s.send(LightboxCoreMessage.OpenedAt({ index: 2 })).emitted(LightboxEvents.ViewedItem({ id: "p2" }))
		s.send(LightboxCoreMessage.Swiped({ by: 1 })).emitted(LightboxEvents.ViewedItem({ id: "p0" }))
		s.send(LightboxCoreMessage.Went({ index: -1 })).emitted(LightboxEvents.ViewedItem({ id: "p2" }))
		expect(s.model.index).toBe(2)
		s.send(LightboxCoreMessage.ClickedStage({ x: 0.2, y: 0.8 }))
		expect(s.model).toMatchObject({ zoomed: true, x: 0.2, y: 0.8 })
		s.send(LightboxCoreMessage.Went({ index: 0 })).emitted(LightboxEvents.ViewedItem({ id: "p0" }))
		expect(s.model.zoomed).toBe(false)
		s.send(LightboxCoreMessage.ChangedOpen({ open: false }))
		expect(s.model.open).toBe(false)
	})
})

describe("lightbox on native", () => {
	it("a thumbnail opens the viewer; the strip, a swipe and Back move and close", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Lightbox, photos)
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				yield* play.fire(role("imagebutton", { name: "Hall, open full size" }), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.tag("modal")).toExist()
				yield* play.expect(Locator.text("2 of 3")).toExist()
				yield* play.expect(role("image", { name: "Hall" })).toExist()
				yield* play.fire(role("button", { name: "1: Kitchen" }), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.text("Morning light")).toExist()
				yield* play.expect(Locator.text("Ana Ruiz")).toExist()
				yield* play.fire(role("image", { name: "Kitchen" }), "panEnd", { x0: 300, y0: 400, moveX: 100, moveY: 410, dx: -200, dy: 10, vx: -1, vy: 0, numberActiveTouches: 0 })
				yield* play.expect(Locator.text("2 of 3")).toExist()
				yield* play.fire(role("button", { name: "Zoom in" }), "press", { x: 0, y: 0 })
				expect(play.root.model()?.zoomed).toBe(true)
				yield* play.expect(role("button", { name: "Zoom out" })).toExist()
				yield* play.fire(Locator.tag("modal"), "requestClose", {})
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
			}),
		))

	it("a press on the picture zooms in at that point", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Lightbox, photos)
				yield* play.fire(role("imagebutton", { name: "Kitchen, open full size" }), "press", { x: 0, y: 0 })
				const stage = role("image", { name: "Kitchen" })
				yield* play.fire(stage, "layout", { layout: { x: 0, y: 100, width: 400, height: 600 } })
				yield* play.fire(stage, "press", { x: 100, y: 400 })
				expect(play.root.model()).toMatchObject({ zoomed: true, x: 0.25, y: 0.5 })
			}),
		))
})
