import * as Native from "@effect/ui-native/Native"
import { TestDevice } from "@effect/ui-native/testing"
import { UiSchema } from "effect/ui"
import { Locator, Play, Scene, Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { FrameIconName } from "../../src/AppFrame.ts"
import { GalleryEvents, GalleryLogic, GalleryMessage, type GalleryProps } from "../../src/Gallery.core.ts"
import { LightboxCoreMessage, LightboxEvents, LightboxLogic, type LightboxProps } from "../../src/Lightbox.core.ts"
import { Button } from "../../src/native/Button.ts"
import { Gallery } from "../../src/native/Gallery.ts"
import { Lightbox } from "../../src/native/Lightbox.ts"
import { Icon, type IconName, iconPaths, PathIcon } from "../../src/native/Icon.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import { role, run, styleOf } from "./native.ts"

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
const pathOf = (s: { readonly get: (locator: Locator.Locator) => Locator.Node }, id: string) => s.get(Locator.testId(id)).children?.find((n) => typeof n === "object" && n.tag === "svgPath") as Locator.Node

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
		s.shared(themeSource.provider, { name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
		expect(styleOf(pathOf(s, "check")).stroke).toBe(dark.color.fg)
	})
})

// ---- Lightbox ---------------------------------------------------------------------------------------

const photos: LightboxProps = {
	label: "Photos of the flat",
	items: ["Kitchen", "Hall", "Bedroom"].map((alt, i) => ({ id: `p${i}`, src: `https://example.com/${i}.jpg`, alt, width: 1200, height: 900, ...(i === 0 ? { caption: "Morning light", credit: "Ana Ruiz" } : {}) })),
}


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

	it("moves, zooms and looks around with keys in reading order", () => {
		const s = Story.start(LightboxLogic, photos)
		s.send(LightboxCoreMessage.OpenedAt({ index: 0 })).emitted(LightboxEvents.ViewedItem({ id: "p0" }))
		s.send(LightboxCoreMessage.PressedKey({ key: "ArrowLeft" })).emitted(LightboxEvents.ViewedItem({ id: "p2" }))
		s.send(LightboxCoreMessage.PressedKey({ key: "Home" })).emitted(LightboxEvents.ViewedItem({ id: "p0" }))
		s.send(LightboxCoreMessage.PressedKey({ key: "End" })).emitted(LightboxEvents.ViewedItem({ id: "p2" }))
		s.send(LightboxCoreMessage.PressedKey({ key: "+" }))
		s.send(LightboxCoreMessage.PressedKey({ key: "ArrowDown" }))
		expect(s.model).toMatchObject({ zoomed: true, y: 0.6 })
		s.send(LightboxCoreMessage.PressedKey({ key: "0" }))
		expect(s.model).toMatchObject({ zoomed: false, x: 0.5, y: 0.5 })
	})
})

describe("lightbox on native", () => {
	it("a thumbnail opens the viewer; the strip, a swipe and Back move and close", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Lightbox, photos)
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				yield* play.fire(role("button", { name: "Hall, open full size" }), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.tag("modal")).toExist()
				yield* play.expect(Locator.text("2 of 3")).toExist()
				yield* play.expect(role("img", { name: "Hall" })).toExist()
				yield* play.fire(role("button", { name: "1: Kitchen" }), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.text("Morning light")).toExist()
				yield* play.expect(Locator.text("Ana Ruiz")).toExist()
				yield* play.fire(role("img", { name: "Kitchen" }), "panEnd", { x0: 300, y0: 400, moveX: 100, moveY: 410, dx: -200, dy: 10, vx: -1, vy: 0, numberActiveTouches: 0 })
				yield* play.expect(Locator.text("2 of 3")).toExist()
				yield* play.fire(role("button", { name: "Zoom in" }), "press", { x: 0, y: 0 })
				yield* play.expect(role("button", { name: "Zoom out" })).toExist()
				yield* play.fire(Locator.tag("modal"), "requestClose", {})
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
			}),
		))

	it("turns the status bar's text light while it's open, and gives it back on close", () =>
		run(
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				const play = yield* Play.make(Lightbox, photos)
				const styles = () => device.log().flatMap((e) => (e._tag === "StatusBarStyle" ? [e.style] : []))
				const before = styles().length
				yield* play.fire(role("button", { name: "Hall, open full size" }), "press", { x: 0, y: 0 })
				yield* Effect.sleep(5)
				expect(styles().slice(before)).toContain("light-content")
				const opened = styles().length
				yield* play.fire(Locator.tag("modal"), "requestClose", {})
				yield* Effect.sleep(5)
				expect(styles().length).toBeGreaterThan(opened)
			}),
		))

	it("a press on the picture zooms in at that point", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Lightbox, photos)
				yield* play.fire(role("button", { name: "Kitchen, open full size" }), "press", { x: 0, y: 0 })
				const stage = role("img", { name: "Kitchen" })
				yield* play.fire(stage, "layout", { layout: { x: 0, y: 100, width: 400, height: 600 } })
				yield* play.fire(stage, "press", { x: 100, y: 400 })
				// the picture scales up about the point pressed, a quarter across and halfway down
				const zoomed = Locator.make("zoomed picture", (root) => Locator.elements(root).filter((node) => JSON.stringify(node.props?.["style"] ?? node.props ?? {}).includes('"transformOrigin":["25%","50%",0]')))
				yield* play.expect(zoomed).toExist()
				yield* play.expect(role("button", { name: "Zoom out" })).toExist()
			}),
		))
})

// ---- Gallery ----------------------------------------------------------------------------------------

const projects: GalleryProps = {
	label: "Projects",
	records: [
		{ id: "r1", title: "Atlas", prefix: "PRJ-1", values: { cover: "https://example.com/atlas.jpg", status: "live", budget: 12000 } },
		{ id: "r2", title: "Beacon", values: { status: "draft", budget: null } },
		{ id: "r3", title: "Comet", values: { cover: "https://example.com/comet.jpg", status: "live", budget: 300 } },
	],
	fields: [
		{ key: "cover", label: "Cover", kind: "attachment" },
		{ key: "status", label: "Status", kind: "select", options: [{ value: "live", label: "Live" }, { value: "draft", label: "Draft" }] },
		{ key: "budget", label: "Budget", kind: "number" },
	],
	view: { cover: "cover", sort: [{ key: "title", direction: "desc" }] },
	create: "New project",
}

describe("gallery core", () => {
	it("opens a known record and creates from the last card", () => {
		const s = Story.start(GalleryLogic, projects)
		s.send(GalleryMessage.ActivatedRecord({ item: "r2" })).emitted(GalleryEvents.RequestedOpen({ item: "r2" }))
		s.send(GalleryMessage.ClickedCreate()).emitted(GalleryEvents.RequestedCreate({}))
		s.send(GalleryMessage.FailedCover({ item: "r1" }))
		expect(s.model.broken).toEqual(["r1"])
	})
})

describe("gallery on native", () => {
	it("draws the cards in the view's order with their fields; a press asks to open, the last card to create", () => {
		const s = Scene.start(Gallery, projects)
		expect(s.all(role("button")).map((n) => n.props?.accessibilityLabel)).toEqual(["Comet, Status Live, Budget 300", "Beacon, Status Draft, Budget –", "PRJ-1 Atlas, Status Live, Budget 12,000", "New project"])
		s.expect(Locator.text("Draft")).toExist()
		// an empty value shows a dash, so fields line up
		s.expect(Locator.text("–")).toExist()
	})

	it("a cover that fails gives way to the record's initial", () => {
		const s = Scene.start(Gallery, projects)
		const atlasCover = Locator.tag("image").pipe(Locator.inside(Locator.testId("gallery-card-r1")))
		s.expect(atlasCover).toExist()
		s.fire(atlasCover, "error", { error: "404" })
		s.expect(atlasCover).toBeAbsent()
		s.expect(Locator.text("A", { exact: false })).toExist()
	})

	it("with no records, shows the empty state", () => {
		const s = Scene.start(Gallery, { label: "Projects", records: [], fields: [], empty: { title: "No projects", hint: "Add one." } })
		s.expect(Locator.text("No projects")).toExist()
		s.expect(Locator.text("Add one.")).toExist()
	})
})
