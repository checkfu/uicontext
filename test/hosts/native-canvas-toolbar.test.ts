import * as Native from "@effect/ui-native/Native"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { describe, expect, it } from "vitest"
import { boardTools } from "../../src/canvas/tools.ts"
import { Toolbar } from "../../src/native/canvas/Toolbar.ts"
import { EDGE_FADE } from "../../src/native/EdgeFade.ts"
import { parseHex } from "../../src/canvas/Color.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"

// A canvas's tools on a phone are a row that scrolls sideways. A tool cut at either edge fades, so
// the row reads as more to scroll: the start only once the row has left it, the end over the
// padding the row ends with, so the last tool clears it.

const Message = UiSchema.TaggedEnum({ Picked: { tool: Schema.String } })
const Bar = Native.component({ name: "Bar", props: Schema.Struct({}), model: Schema.Null, message: Message, reads: { theme: themeSource } }).make({
	init: () => null,
	update: { Picked: ($) => $.model },
	view: (h) => Toolbar(h, { tool: "select", groups: boardTools, onToolChange: (tool) => Message.Picked({ tool }) }),
})

const all = (s: Scene.Scene<any, any, any, any>) => s.all(Locator.make("all", (root) => Locator.elements(root)))

const start = (scheme: "light" | "dark", os: "ios" | "android") => {
	const value = { name: "default", scheme, reduceMotion: false, fonts: {}, os } as const
	const s = Scene.start(Bar, {})
	s.shared(themeSource.provider, value)
	return { nodes: all(s), theme: themeFor(value) }
}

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

	it("leaves the fades to Android's own scroll view", () => {
		const { nodes } = start("dark", "android")
		expect(nodes.find((n) => n.props?.role === "toolbar")?.props?.fadingEdgeLength).toBe(EDGE_FADE)
		expect(nodes.filter((n) => n.props?.width === EDGE_FADE && n.props?.pointerEvents === "none")).toHaveLength(0)
	})
})
