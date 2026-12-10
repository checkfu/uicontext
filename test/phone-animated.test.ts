import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { makeAnimatedModule } from "../www/src/phone/animated.ts"

// The phone preview runs the kit's animations in the page: a value a scroll view drives reaches the
// views it styles, as a large title's fade does, and a timed animation steps on the page's frames.

const frames: Array<(now: number) => void> = []
let now = 0

beforeEach(() => {
	frames.length = 0
	now = 0
	vi.stubGlobal("requestAnimationFrame", (f: (now: number) => void) => frames.push(f))
})
afterEach(() => vi.unstubAllGlobals())

const run = (ms: number) => {
	for (let t = 0; t < ms; t += 16) {
		now += 16
		for (const f of frames.splice(0)) f(now)
	}
}

// a view's opacity from a scroll offset: 0 at rest, 1 once the list is 49 points down
const fade = () => {
	const shown = new Map<number, Readonly<Record<string, string>> | undefined>()
	const animated = makeAnimatedModule({ style: (tag, css) => shown.set(tag, css) }, () => {})
	const m = animated.module
	m.createAnimatedNode(1, { type: "value", value: 0, offset: 0 })
	m.addAnimatedEventToView(7, "onScroll", { nativeEventPath: ["contentOffset", "y"], animatedValueTag: 1 })
	m.createAnimatedNode(2, { type: "interpolation", inputRange: [33, 49], outputRange: [0, 1], extrapolateLeft: "clamp", extrapolateRight: "clamp" })
	m.connectAnimatedNodes(1, 2)
	m.createAnimatedNode(3, { type: "style", style: { opacity: 2 } })
	m.connectAnimatedNodes(2, 3)
	m.createAnimatedNode(4, { type: "props", props: { style: 3 } })
	m.connectAnimatedNodes(3, 4)
	m.connectAnimatedNodeToView(4, 9)
	return { animated, shown }
}

describe("the phone preview's animation driver", () => {
	it("follows a scroll: hidden at rest, faded in past the title", () => {
		const { animated, shown } = fade()
		expect(shown.get(9)).toEqual({ opacity: "0" })
		animated.scrolled(7, { contentOffset: { x: 0, y: 41 } })
		expect(shown.get(9)).toEqual({ opacity: "0.5" })
		animated.scrolled(7, { contentOffset: { x: 0, y: 200 } })
		expect(shown.get(9)).toEqual({ opacity: "1" })
		// another view's scroll moves nothing
		animated.scrolled(8, { contentOffset: { x: 0, y: 0 } })
		expect(shown.get(9)).toEqual({ opacity: "1" })
	})

	it("steps a timed animation on the page's frames, ends it, and lets the view go", () => {
		const shown = new Map<number, Readonly<Record<string, string>> | undefined>()
		const m = makeAnimatedModule({ style: (tag, css) => shown.set(tag, css) }, () => {}).module
		m.createAnimatedNode(1, { type: "value", value: 0, offset: 0 })
		m.createAnimatedNode(2, { type: "transform", transforms: [{ type: "animated", property: "translateY", nodeTag: 1 }] })
		m.connectAnimatedNodes(1, 2)
		m.createAnimatedNode(3, { type: "style", style: { transform: 2 } })
		m.connectAnimatedNodes(2, 3)
		m.createAnimatedNode(4, { type: "props", props: { style: 3 } })
		m.connectAnimatedNodes(3, 4)
		m.connectAnimatedNodeToView(4, 5)
		const end = vi.fn()
		m.startAnimatingNode(1, 1, { type: "frames", frames: [0, 0.25, 0.5, 0.75, 1], toValue: 20 }, end)
		run(48)
		expect(shown.get(5)?.["transform"]).toMatch(/^translateY\((5|10)px\)$/u)
		run(200)
		expect(shown.get(5)).toEqual({ transform: "translateY(20px)" })
		expect(end).toHaveBeenCalledWith(expect.objectContaining({ finished: true }))
		m.disconnectAnimatedNodeFromView(4, 5)
		expect(shown.get(5)).toBeUndefined()
	})

	it("settles a spring on its target, and a stopped animation says it didn't finish", () => {
		const m = makeAnimatedModule({ style: () => {} }, () => {}).module
		const values: Array<number> = []
		const heard = makeAnimatedModule({ style: () => {} }, (_event, payload) => values.push((payload as { readonly value: number }).value)).module
		heard.createAnimatedNode(1, { type: "value", value: 0, offset: 0 })
		heard.startListeningToAnimatedNodeValue(1)
		heard.startAnimatingNode(1, 1, { type: "spring", stiffness: 230.2, damping: 22, mass: 1, initialVelocity: 0, overshootClamping: false, restDisplacementThreshold: 0.001, restSpeedThreshold: 0.001, toValue: 1 }, undefined)
		run(3000)
		expect(values.at(-1)).toBe(1)

		m.createAnimatedNode(1, { type: "value", value: 0, offset: 0 })
		const end = vi.fn()
		m.startAnimatingNode(2, 1, { type: "frames", frames: [0, 0.5, 1], toValue: 1 }, end)
		m.stopAnimation(2)
		expect(end).toHaveBeenCalledWith(expect.objectContaining({ finished: false }))
	})

	it("with reduced motion, puts timed, spring and decay animations at their end at once", () => {
		vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce") }))
		const values: Array<number> = []
		const m = makeAnimatedModule({ style: () => {} }, (_event, payload) => values.push((payload as { readonly value: number }).value)).module
		m.createAnimatedNode(1, { type: "value", value: 0, offset: 0 })
		m.startListeningToAnimatedNodeValue(1)
		const end = vi.fn()
		m.startAnimatingNode(1, 1, { type: "frames", frames: [0, 0.5, 1], toValue: 20 }, end)
		expect(values.at(-1)).toBe(20)
		m.startAnimatingNode(2, 1, { type: "spring", stiffness: 230.2, damping: 22, mass: 1, initialVelocity: 0, toValue: 1 }, end)
		expect(values.at(-1)).toBe(1)
		m.startAnimatingNode(3, 1, { type: "decay", velocity: 1, deceleration: 0.998 }, end)
		expect(values.at(-1)).toBeCloseTo(501)
		expect(end).toHaveBeenCalledTimes(3)
		expect(frames).toHaveLength(0)
	})
})
