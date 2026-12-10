import * as Native from "@effect/ui-native/Native"
import { TestDevice } from "@effect/ui-native/testing"
import { Locator, Play, Scene, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { UiSchema } from "effect/ui"
import { describe, expect, it } from "vitest"
import { boardTools } from "../../src/canvas/tools.ts"
import { Toolbar } from "../../src/native/canvas/Toolbar.ts"
import { EDGE_FADE } from "../../src/native/EdgeFade.ts"
import { parseHex } from "../../src/canvas/Color.ts"
import { ThemeProvider, themeFor, themeSource } from "../../src/native/Theme.ts"
import { ReadingDirectionProvider } from "../../src/native/Direction.ts"
import { DirectionKey } from "../../src/direction/key.ts"

// A canvas's tools on a phone are a row that scrolls sideways. A tool cut at either edge fades, so
// the row reads as more to scroll: the start only once the row has left it, the end over the
// padding the row ends with, so the last tool clears it.

const Message = UiSchema.TaggedEnum({ Picked: { tool: Schema.String } })
const Bar = Native.component({ name: "Bar", props: Schema.Struct({}), model: Schema.Null, message: Message, reads: { theme: themeSource } }).make({
	init: () => null,
	update: { Picked: ($) => $.model },
	view: (h) => Toolbar(h, { tool: "select", groups: boardTools, onToolChange: (tool) => Message.Picked({ tool }) }),
})

// the bar in a right-to-left app, on an iPhone
const RightToLeft = Native.component({ name: "RightToLeft", props: Schema.Struct({}), model: Schema.Null, message: Message }).make({
	init: () => null,
	update: { Picked: ($) => $.model },
	view: (h) => ThemeProvider(h, { props: { scheme: "light" }, view: () => ReadingDirectionProvider(h, { props: { direction: "rtl" }, view: () => Bar(h, { key: "bar", props: {} }) }) }),
})

// the bar on an Android phone
const OnAndroid = Native.component({ name: "OnAndroid", props: Schema.Struct({}), model: Schema.Null, message: Message }).make({
	init: () => null,
	update: { Picked: ($) => $.model },
	view: (h) => ThemeProvider(h, { props: { scheme: "light" }, view: () => Bar(h, { key: "bar", props: {} }) }),
})

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))
const phone = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<typeof layers>>) => effect.pipe(Effect.scoped, Effect.provide(layers), Effect.runPromise)
const androidLayers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("android"))
const androidPhone = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<typeof androidLayers>>) => effect.pipe(Effect.scoped, Effect.provide(androidLayers), Effect.runPromise)

const everything = Locator.make("all", (root) => Locator.elements(root))

const begin = (scheme: "light" | "dark", os: "ios" | "android", direction: "ltr" | "rtl" = "ltr") => {
	const value = { name: "default", scheme, reduceMotion: false, fonts: {}, os } as const
	const s = Scene.start(Bar, {})
	s.shared(themeSource.provider, value)
	s.shared(DirectionKey, direction)
	return { s, theme: themeFor(value) }
}
const start = (scheme: "light" | "dark", os: "ios" | "android", direction: "ltr" | "rtl" = "ltr") => {
	const { s, theme } = begin(scheme, os, direction)
	return { nodes: s.all(everything), theme }
}
const angle = (node: Locator.Node) => ((node.props ?? {}).backgroundImage as ReadonlyArray<{ readonly direction: { readonly value: number } }>)[0]!.direction.value
const fadesOf = (nodes: ReadonlyArray<Locator.Node>) => {
	const fades = nodes.filter((n) => n.props?.width === EDGE_FADE && n.props?.pointerEvents === "none")
	return { first: fades.find((n) => n.props?.start === 0)!, last: fades.find((n) => n.props?.end === 0)! }
}

/** a fade's opacity, as it animates to it */
const opacityOf = (node: Locator.Node) => ((node.props ?? {}).animation as { readonly opacity: { readonly value: number } }).opacity.value
// the solid end of a fade's gradient, as native reads it
const solid = (node: Locator.Node) => ((node.props ?? {}).backgroundImage as ReadonlyArray<{ readonly colorStops: ReadonlyArray<{ readonly color: number }> }>)[0]!.colorStops[1]!.color
const processed = (hex: string) => {
	const c = parseHex(hex)!
	return ((Math.round(c.a * 255) << 24) | (Math.round(c.r) << 16) | (Math.round(c.g) << 8) | Math.round(c.b))
}

describe("a canvas's toolbar on native", () => {
	for (const scheme of ["light", "dark"] as const) {
		it(`fades the start once scrolled and the end over its padding, in the panel's color, in ${scheme}`, () => {
			const { nodes, theme } = start(scheme, "ios")
			const row = nodes.find((n) => n.props?.role === "toolbar")!
			const source = row.props?.animationSource as string
			expect(source).toBeTruthy()
			expect(row.props?.contentContainerStyle).toMatchObject({ paddingEnd: EDGE_FADE })
			const fades = nodes.filter((n) => n.props?.width === EDGE_FADE && n.props?.pointerEvents === "none")
			const first = fades.find((n) => n.props?.start === 0)!
			const last = fades.find((n) => n.props?.end === 0)!
			// clear at rest, solid once the row has scrolled the fade's width
			expect(first.props?.animation).toMatchObject({ opacity: { value: { input: { _tag: "Scroll", source, axis: "x" }, inputRange: [0, EDGE_FADE], outputRange: [0, 1] } } })
			expect(last.props?.animation).toBeUndefined()
			for (const fade of [first, last]) expect(solid(fade)).toBe(processed(theme.color.panel))
		})
	}

	it("lays out left to right, each fade solid toward its edge", () => {
		const { nodes } = start("light", "ios")
		const { first, last } = fadesOf(nodes)
		expect(nodes.find((n) => n.props?.role === "toolbar")?.props?.onScroll).toBeUndefined()
		// the start on the left goes solid leftward, the end on the right rightward
		expect([angle(first), angle(last)]).toEqual([270, 90])
	})

	it("right to left, flips each fade and shows the start once the row has left it", () => {
		const { s } = begin("light", "ios", "rtl")
		const toolbar = Locator.make("row", (root) => Locator.elements(root).filter((n) => n.props?.role === "toolbar"))
		// the row lays out in the reading direction, whichever way the device does
		expect(s.all(everything).filter((n) => n.props?.direction !== undefined).map((n) => n.props?.direction)).toEqual(["rtl"])
		const fades = () => fadesOf(s.all(everything))
		// the start, now on the right, goes solid rightward; the end, on the left, leftward
		expect([angle(fades().first), angle(fades().last)]).toEqual([90, 270])
		expect(opacityOf(fades().first)).toBe(0)
		expect(s.all(toolbar)).toHaveLength(1)
	})

	it("right to left, shows the start once the row has scrolled from it, and hides it back there", () =>
		Effect.gen(function* () {
			const play = yield* Play.make(RightToLeft, {})
			const toolbar = Locator.make("row", (root) => Locator.elements(root).filter((n) => n.props?.role === "toolbar"))
			yield* play.expect(toolbar).toExist()
			const shown = () => opacityOf(fadesOf(Locator.elements(play.root.container)).first)
			expect(shown()).toBe(0)
			// right to left, the offset counts from the left: 600 is the start of a row 1,000 wide in 400
			const at = (x: number) => play.fire(toolbar, "scroll", { x, y: 0, width: 400, height: 60, contentWidth: 1000, contentHeight: 60 })
			yield* at(560)
			expect(shown()).toBe(1)
			yield* at(0)
			expect(shown()).toBe(1)
			yield* at(600)
			expect(shown()).toBe(0)
		}).pipe(phone))

	it("leaves the fades to Android's own scroll view", () => {
		const { nodes } = start("dark", "android")
		expect(nodes.find((n) => n.props?.role === "toolbar")?.props?.fadingEdgeLength).toEqual({ start: 0, end: EDGE_FADE })
		expect(nodes.filter((n) => n.props?.width === EDGE_FADE && n.props?.pointerEvents === "none")).toHaveLength(0)
	})

	// Android draws its fade at an edge whether or not the row has scrolled: at rest the start faded
	// over the picked tool
	it("on Android, fades the start only once the row has left it", () =>
		Effect.gen(function* () {
			const play = yield* Play.make(OnAndroid, {})
			const toolbar = Locator.make("row", (root) => Locator.elements(root).filter((n) => n.props?.role === "toolbar"))
			const edges = () => play.root.get(toolbar).props?.fadingEdgeLength
			yield* play.expect(toolbar).toExist()
			expect(edges()).toEqual({ start: 0, end: EDGE_FADE })
			const at = (x: number) => play.fire(toolbar, "scroll", { x, y: 0, width: 400, height: 60, contentWidth: 1000, contentHeight: 60 })
			yield* at(40)
			expect(edges()).toEqual({ start: EDGE_FADE, end: EDGE_FADE })
			yield* at(0)
			expect(edges()).toEqual({ start: 0, end: EDGE_FADE })
		}).pipe(androidPhone))
})
