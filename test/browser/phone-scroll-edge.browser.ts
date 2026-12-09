import type { NativeNode } from "@effect/ui-native/NativeHost"
import { afterEach, expect, it } from "vitest"
import { makeSurface } from "../../www/src/phone/fabric.ts"

// The phone preview's lists bounce at their edges under a wheel or trackpad. A flick's tail of
// shrinking wheel events once held the list out until it ended; it then sprang back just as the list
// looked still, and a press landed on the row above. It springs back as the tail starts.

let root: HTMLElement | undefined
afterEach(() => root?.remove())

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

it("springs a list back from its edge as a flick's wheel events shrink, not after they stop", async () => {
	root = document.createElement("div")
	root.style.cssText = "position: relative; width: 300px; height: 400px; overflow: hidden"
	document.body.append(root)
	const surface = makeSurface(root, { os: "ios", insets: { top: 0, bottom: 0 }, back: () => {} })
	const { ui } = surface
	let tag = 0
	const node = (viewName: string, props: Record<string, unknown>, ...children: ReadonlyArray<unknown>) => {
		let made = ui.createNode((tag += 2), viewName, 1, props, {} as NativeNode)
		for (const child of children) made = ui.appendChild(made, child)
		return made
	}
	const rows = Array.from({ length: 30 }, () => node("RCTView", { height: 44 }))
	const list = node("RCTScrollView", { flex: 1 }, node("RCTScrollContentView", {}, ...rows))
	const set = ui.createChildSet(1)
	ui.appendChildToSet(set, node("RCTView", { flex: 1 }, list))
	ui.completeRoot(1, set)
	const scroller = root.querySelector<HTMLElement>("[data-scroll]")!
	scroller.scrollTop = scroller.scrollHeight
	const row = scroller.firstElementChild!.lastElementChild as HTMLElement
	const rest = row.getBoundingClientRect().top
	// a flick into the bottom edge: a few full events, then a long shrinking tail
	const deltas = [60, 60, 60, ...Array.from({ length: 40 }, (_, i) => 50 - i * 1.2)]
	for (const deltaY of deltas) {
		scroller.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true }))
		await wait(16)
	}
	// the tail is over and the list looks still: nothing moves under the pointer from here on
	const still = row.getBoundingClientRect().top
	await wait(700)
	expect(Math.abs(row.getBoundingClientRect().top - still)).toBeLessThan(2)
	expect(Math.abs(still - rest)).toBeLessThan(2)
	surface.dispose()
})
