import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { TestDevice } from "@effect/ui-native/testing"
import { UiSchema } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { directionOf, directionSource, readingDirection } from "../../src/direction/key.ts"
import { layoutFor, sizeClassOf, splitStack } from "../../src/layout/key.ts"
import { AppFrame, type FrameSection } from "../../src/native/AppFrame.ts"
import { ReadingDirectionProvider } from "../../src/native/Direction.ts"
import { type Hinge, LayoutProvider, layoutOf, layoutSource, splits } from "../../src/native/Layout.ts"
import { Sheet } from "../../src/native/Sheet.ts"
import { ThemeProvider, themeSource } from "../../src/native/Theme.ts"
import { role, styleOf } from "./native.ts"

// One app at the sizes it meets: a phone upright and on its side, a tablet each way, and two screens
// spanned across a hinge. The frame picks a drawer or a sidebar, one pane or two, and a sheet from
// the bottom or a dialog, from the size class the layout provider shares.

const phone = { width: 390, height: 844 }
const phoneSideways = { width: 844, height: 390 }
const tabletUpright = { width: 820, height: 1180 }
const tablet = { width: 1180, height: 820 }
const spanned = { width: 1114, height: 705 }
const hinge: Hinge = { start: 540, width: 34 }

const Msg = UiSchema.TaggedEnum({ ChangedDrawer: { open: Schema.Boolean }, Opened: { href: Schema.String }, ClosedSheet: {} })

const inbox = { id: "inbox", label: "Inbox", href: "/inbox", icon: "inbox" as const }
const issues = { id: "issues", label: "Issues", href: "/issues", icon: "issues" as const }
const tap = { x: 0, y: 0 }
const sections: ReadonlyArray<FrameSection> = [{ items: [issues] }, { label: "Teams", items: [{ id: "web", label: "Web", href: "/web" }] }]

const Shell = Native.component({
	name: "Shell",
	props: Schema.Struct({ sheet: Schema.Boolean, single: Schema.Boolean }),
	model: Schema.Struct({ drawer: Schema.Boolean, sheet: Schema.Boolean }),
	message: Msg,
	reads: { theme: themeSource, layout: layoutSource },
}).make({
	init: ($) => ({ drawer: false, sheet: $.props.sheet }),
	update: {
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		Opened: ($) => $.model,
		ClosedSheet: ($) => $.evolve({ sheet: false }),
	},
	view: (h, model) =>
		h.view.style({ flex: 1 }).children(
			AppFrame(h, {
				app: { name: "Northstar", mark: "N", href: "/" },
				sections,
				tabBar: [inbox, issues],
				current: "issues",
				title: "Issues",
				navigate: (href) => Msg.Opened({ href }),
				drawer: { open: model.drawer, onOpenChange: (open) => Msg.ChangedDrawer({ open }) },
				main: h.text.children("issue list"),
				...(splits(layoutOf(h)) && !h.props.single ? { detail: h.text.children("issue detail"), detailTitle: "NS-12" } : {}),
			}),
			Sheet(h, { open: model.sheet, title: "New issue", onOpenChange: () => Msg.ClosedSheet(), children: h.text.children("form") }),
		),
})

const App = Native.component({
	name: "App",
	props: Schema.Struct({ hinge: Schema.NullOr(Schema.Struct({ start: Schema.Number, width: Schema.Number })), sheet: Schema.Boolean, single: Schema.Boolean }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { props: { hinge: h.props.hinge }, view: () => Shell(h, { props: { sheet: h.props.sheet, single: h.props.single } }) }) }),
})

const at = <A, E>(size: { readonly width: number; readonly height: number }, journey: (play: Play.Play<unknown, unknown, unknown, unknown>) => Effect.Effect<A, E, unknown>, options: { readonly hinge?: Hinge; readonly sheet?: boolean; readonly single?: boolean; readonly os?: "ios" | "android" } = {}) =>
	Effect.gen(function* () {
		const device = yield* TestDevice.TestDevice
		device.resize(size)
		const play = yield* Play.make(App, { hinge: options.hinge ?? null, sheet: options.sheet ?? false, single: options.single ?? false })
		return yield* journey(play as never)
	}).pipe(
		(effect) => effect as Effect.Effect<A, E, Scope.Scope | TestHost.TestHost | TestDevice.TestDevice>,
		Effect.scoped,
		Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer(options.os ?? "ios"))),
		Effect.runPromise,
	)

const drawerButton = role("button", { name: "Show navigation" })
const sidebar = role("navigation")
const tab = role("button", { name: "Inbox" })

describe("size classes", () => {
	it("names a window by its width, as the browser's container queries do", () => {
		expect([phone, phoneSideways, tabletUpright, tablet].map((s) => sizeClassOf(s.width))).toEqual(["compact", "medium", "medium", "expanded"])
		expect(sizeClassOf(639)).toBe("compact")
		expect(sizeClassOf(640)).toBe("medium")
		expect(sizeClassOf(1024)).toBe("expanded")
		expect(splits(layoutFor(820, 1180))).toBe(false)
		expect(splits(layoutFor(1114, 705, hinge))).toBe(true)
	})

	it("splits a stack at the first record a list opened", () => {
		const entry = (route: string) => ({ route })
		const isRecord = (route: string) => route.startsWith("issue:")
		expect(splitStack([entry("issues")], isRecord)).toEqual({ list: [entry("issues")], detail: undefined })
		expect(splitStack([entry("issues"), entry("issue:1"), entry("issue:2")], isRecord)).toEqual({ list: [entry("issues")], detail: entry("issue:2") })
		// a place opened over a record goes on top of the stack, with nothing beside it
		expect(splitStack([entry("issues"), entry("issue:1"), entry("inbox")], isRecord).detail).toBeUndefined()
		// a link straight to a record has no list to sit beside
		expect(splitStack([entry("issue:1")], isRecord)).toEqual({ list: [entry("issue:1")], detail: undefined })
	})
})

describe("the frame at each size", () => {
	it("on a phone upright: one pane, the drawer's button and the tab bar", () =>
		at(phone, (play) =>
			Effect.gen(function* () {
				yield* play.expect(drawerButton).toExist()
				yield* play.expect(tab).toExist()
				yield* play.expect(sidebar).toBeAbsent()
				yield* play.expect(Locator.text("issue detail")).toBeAbsent()
			})))

	it("on a phone on its side: the links beside the page, and no tab bar under it", () =>
		at(phoneSideways, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.expect(drawerButton).toBeAbsent()
				yield* play.expect(tab).toBeAbsent()
				// the tab bar's places the sections don't list join the sidebar
				yield* play.expect(role("link", { name: "Inbox" })).toExist()
				yield* play.expect(Locator.text("issue detail")).toBeAbsent()
			})))

	it("on a tablet upright: a sidebar and one pane", () =>
		at(tabletUpright, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.expect(Locator.text("issue detail")).toBeAbsent()
			})))

	it("on a tablet on its side: the sidebar, the list and its record", () =>
		at(tablet, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.expect(Locator.text("issue list")).toExist()
				yield* play.expect(Locator.text("issue detail")).toExist()
			})))

	it("across two screens: the list on one and its record on the other, the links in a drawer", () =>
		at(spanned, (play) =>
			Effect.gen(function* () {
				yield* play.expect(drawerButton).toExist()
				yield* play.expect(sidebar).toBeAbsent()
				yield* play.expect(Locator.text("issue detail")).toExist()
			}), { hinge }))

	it("across two screens with one pane: the links on one screen and the page on the other", () =>
		at(spanned, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.expect(drawerButton).toBeAbsent()
				yield* play.expect(tab).toBeAbsent()
				yield* play.expect(Locator.text("issue list")).toExist()
			}), { hinge, single: true }))

	it("follows the window as it turns", () =>
		Effect.gen(function* () {
			const device = yield* TestDevice.TestDevice
			const play = yield* Play.make(App, { hinge: null, sheet: false, single: false })
			yield* play.expect(drawerButton).toExist()
			device.resize(tablet)
			yield* play.expect(Locator.text("issue detail")).toExist()
			yield* play.expect(drawerButton).toBeAbsent()
			device.resize(phone)
			yield* play.expect(drawerButton).toExist()
			yield* play.expect(Locator.text("issue detail")).toBeAbsent()
		}).pipe(
			(effect) => effect as Effect.Effect<void, unknown, Scope.Scope | TestHost.TestHost | TestDevice.TestDevice>,
			Effect.scoped,
			Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))),
			Effect.runPromise,
		))
})

// a screen with state of its own, in an app that doesn't read the layout: the frame reads it
const Counted = UiSchema.TaggedEnum({ Pressed: {} })
const Counter = Native.component({
	name: "Counter",
	props: Schema.Struct({}),
	model: Schema.Struct({ count: Schema.Number }),
	message: Counted,
}).make({
	init: () => ({ count: 0 }),
	update: { Pressed: ($) => $.evolve({ count: $.model.count + 1 }) },
	view: (h, model) => Pressable(h, { onPress: Counted.Pressed() }).prop("role", "button").prop("accessibilityLabel", "Count").children(h.text.children(`Counted ${model.count}`)),
})

const Plain = Native.component({
	name: "Plain",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: Msg,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		AppFrame(h, {
			app: { name: "Northstar", mark: "N", href: "/" },
			sections,
			current: "issues",
			title: "Issues",
			navigate: (href) => Msg.Opened({ href }),
			drawer: { open: false, onOpenChange: (open) => Msg.ChangedDrawer({ open }) },
			main: Counter(h, { props: {} }),
		}),
})

const PlainApp = Native.component({ name: "PlainApp", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => Plain(h, { props: {} }) }) }),
})

describe("turning the device", () => {
	it("keeps a screen's state, with the frame reading the layout itself", () =>
		Effect.gen(function* () {
			const device = yield* TestDevice.TestDevice
			const play = yield* Play.make(PlainApp, {})
			yield* play.expect(drawerButton).toExist()
			yield* play.fire(role("button", { name: "Count" }), "press", tap)
			yield* play.fire(role("button", { name: "Count" }), "press", tap)
			yield* play.expect(Locator.text("Counted 2")).toExist()
			device.resize(tablet)
			yield* play.expect(sidebar).toExist()
			yield* play.expect(Locator.text("Counted 2")).toExist()
			device.resize(phone)
			yield* play.expect(drawerButton).toExist()
			yield* play.expect(Locator.text("Counted 2")).toExist()
		}).pipe(
			(effect) => effect as Effect.Effect<void, unknown, Scope.Scope | TestHost.TestHost | TestDevice.TestDevice>,
			Effect.scoped,
			Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))),
			Effect.runPromise,
		))
})

describe("a sheet at each size", () => {
	const panel = role("heading", { name: "New issue" })
	const styled = (name: string, match: (style: Readonly<Record<string, unknown>>) => boolean) =>
		Locator.make(name, (root) => Locator.elements(root).filter((node) => match(styleOf(node))))
	const handle = styled("handle", (s) => s["width"] === 36 && s["height"] === 5)
	const dialog = styled("dialog", (s) => s["maxWidth"] === 560)
	it("comes up from the bottom of a phone, with its handle", () =>
		at(phone, (play) =>
			Effect.gen(function* () {
				yield* play.expect(panel).toExist()
				expect(play.root.all(handle)).toHaveLength(1)
				expect(play.root.all(dialog)).toHaveLength(0)
			}), { sheet: true }))

	it("takes Android's corners and handle on Android", () =>
		at(phone, (play) =>
			Effect.gen(function* () {
				yield* play.expect(panel).toExist()
				expect(play.root.all(handle)).toHaveLength(0)
				expect(play.root.all(styled("Android handle", (s) => s["width"] === 32 && s["height"] === 4))).toHaveLength(1)
				expect(play.root.all(styled("Android corners", (s) => s["borderTopStartRadius"] === 28))).toHaveLength(1)
			}), { sheet: true, os: "android" }))

	it("opens on Android with no band above the handle: the screen takes the insets, not the panel", () =>
		at(phone, (play) =>
			Effect.gen(function* () {
				const android = styled("Android handle", (s) => s["width"] === 32 && s["height"] === 4)
				yield* play.expect(android).toExist()
				const insets = Locator.make("safe area", (root) => Locator.elements(root).filter((n) => n.tag === "safeArea"))
				const panels = play.root.all(styled("Android corners", (s) => s["borderTopStartRadius"] === 28))
				expect(panels).toHaveLength(1)
				// nothing inside the panel pads for the status bar
				expect(Locator.elements(panels[0]!).some((n) => n.tag === "safeArea")).toBe(false)
				// the panel sits inside the screen's safe area, on its bottom inset
				expect(play.root.all(insets).some((area) => Locator.elements(area).includes(panels[0]!))).toBe(true)
			}), { sheet: true, os: "android" }))

	it("on Android with the keyboard up, the panel's color fills the inset band over the keyboard", () =>
		at(phone, (play) =>
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				const skirt = (bottom: number) => styled(`skirt ${bottom} up`, (s) => s["height"] === 96 && s["position"] === "absolute" && s["bottom"] === bottom)
				yield* play.expect(skirt(0)).toExist()
				device.setMeasure(() => ({ x: 0, y: 0, width: phone.width, height: phone.height }))
				device.showKeyboard(300)
				yield* play.expect(skirt(300)).toExist()
				device.hideKeyboard()
				yield* play.expect(skirt(0)).toExist()
			}), { sheet: true, os: "android" }))

	it("stands in the middle of a tablet, as a dialog", () =>
		at(tablet, (play) =>
			Effect.gen(function* () {
				yield* play.expect(panel).toExist()
				expect(play.root.all(dialog)).toHaveLength(1)
				expect(play.root.all(handle)).toHaveLength(0)
			}), { sheet: true }))

	// a screen that reads nothing of the layout still gets a dialog on a tablet, and a phone's sheet
	// with no provider at all
	const Plain = Native.component({ name: "Plain", props: Schema.Struct({}), model: Schema.Struct({ open: Schema.Boolean }), message: Msg }).make({
		init: () => ({ open: true }),
		update: { ClosedSheet: ($) => $.set({ open: false }), ChangedDrawer: ($) => $.model, Opened: ($) => $.model },
		view: (h, model) => h.view.children(Sheet(h, { open: model.open, title: "New issue", onOpenChange: () => Msg.ClosedSheet(), children: h.text.children("form") })),
	})
	const plainAt = (provided: boolean) =>
		Native.component({ name: "PlainApp", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never }).make({
			init: () => ({}),
			update: ($) => $.model,
			view: (h) => (provided ? LayoutProvider(h, { view: () => Plain(h, { props: {} }) }) : Plain(h, { props: {} })),
		})
	const mount = (size: { readonly width: number; readonly height: number }, provided: boolean) =>
		Effect.gen(function* () {
			const device = yield* TestDevice.TestDevice
			device.resize(size)
			return yield* Play.make(plainAt(provided), {})
		})

	it.each([
		["a tablet, with a provider", tablet, true, 1],
		["a tablet, without one", tablet, false, 0],
	] as const)("reads the layout itself: %s", (_, size, provided, dialogs) =>
		mount(size, provided).pipe(
			Effect.flatMap((play) => Effect.gen(function* () {
				yield* play.expect(panel).toExist()
				expect(play.root.all(dialog)).toHaveLength(dialogs)
				// its close button still reaches the screen that owns it
				yield* play.fire(role("button", { name: "Close" }), "press", tap)
				yield* play.expect(panel).toBeAbsent()
			})),
			Effect.scoped,
			Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))),
			Effect.runPromise,
		))

	it("rises above the keyboard, so the field being typed in stays in sight", () =>
		mount(phone, false).pipe(
			Effect.flatMap((play) => Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				yield* play.expect(panel).toExist()
				const raised = styled("raised", (s) => s["paddingBottom"] === 300)
				expect(play.root.all(raised)).toHaveLength(0)
				// the sheet's frame fills the screen, so a keyboard 300 tall covers its bottom 300
				device.setMeasure(() => ({ x: 0, y: 0, width: phone.width, height: phone.height }))
				device.showKeyboard(300)
				yield* play.expect(raised).toExist()
				device.hideKeyboard()
				yield* play.expect(raised).toBeAbsent()
			})),
			Effect.scoped,
			Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))),
			Effect.runPromise,
		))
})

describe("rounded views on Android", () => {
	// React Native folds a view that draws nothing into its parent; one whose background came later
	// lost its corners on Android. Rounded styles keep their own view there, so a pill stays round.
	it("keeps a tab's pill as its own view, before it turns current", () =>
		at(phone, (play) =>
			Effect.gen(function* () {
				const pill = Locator.make("pill", (root) => Locator.elements(root).filter((n) => Number(styleOf(n)["borderRadius"]) > 0 && styleOf(n)["width"] === 64 && styleOf(n)["height"] === 32))
				yield* play.expect(pill).toExist()
				const pills = play.root.all(pill)
				expect(pills.length).toBeGreaterThan(1)
				expect(pills.every((n) => styleOf(n)["collapsable"] === false)).toBe(true)
			}), { os: "android" }))
})

describe("one set of widths for every host", () => {
	it("the browser's shell turns at the same widths as the size classes", async () => {
		const { NARROW, MEDIUM: SHELL_MEDIUM } = await import("../../src/AppShell.ts")
		const { MEDIUM, EXPANDED } = await import("../../src/layout/key.ts")
		expect([NARROW, SHELL_MEDIUM]).toEqual([MEDIUM, EXPANDED])
		const source = await import("node:fs").then((fs) => fs.readFileSync(new URL("../../src/AppFrame.ts", import.meta.url), "utf8"))
		expect(source).toContain(`@container (max-width: ${MEDIUM - 1}px)`)
	})
})

describe("reading direction", () => {
	const Reader = Native.component({ name: "Reader", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never, reads: { direction: directionSource } }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => h.text.children(`reads ${readingDirection(h.reads)}`),
	})
	const AppAt = (direction: "ltr" | "rtl" | undefined) =>
		Native.component({ name: "DirectionApp", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never }).make({
			init: () => ({}),
			update: ($) => $.model,
			view: (h) =>
				LayoutProvider(h, {
					view: () => (direction === undefined ? Reader(h, { props: {} }) : ReadingDirectionProvider(h, { props: { direction }, view: () => Reader(h, { props: {} }) })),
				}),
		})
	const reads = (direction: "ltr" | "rtl" | undefined, expected: string) =>
		Effect.gen(function* () {
			const play = yield* Play.make(AppAt(direction), {})
			yield* play.expect(Locator.text(`reads ${expected}`)).toExist()
		}).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))), Effect.runPromise)

	it("every app gets one with its layout, left to right on a device that lays out that way", () => reads(undefined, "ltr"))
	it("a provider nearer in says otherwise", () => reads("rtl", "rtl"))
	it("follows the language when nothing else says", () => {
		expect(readingDirection({ locale: { direction: directionOf("ar_EG") } })).toBe("rtl")
		expect(readingDirection({ direction: "ltr", locale: { direction: "rtl" } })).toBe("ltr")
		expect(readingDirection({})).toBe("ltr")
	})
})
