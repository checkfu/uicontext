import type { NativeNode } from "@effect/ui-native/NativeHost"
import { afterEach, expect, it } from "vitest"
import { makeSurface } from "../../www/src/phone/fabric.ts"

// The phone preview's surface draws a modal over the whole screen, as a device does: a sheet opened
// from a screen inside a tab (a moved, transformed view) still covers the tab bar below it.

let root: HTMLElement | undefined
afterEach(() => root?.remove())

it("draws a modal over the whole screen, whatever view holds it", () => {
	root = document.createElement("div")
	root.style.cssText = "position: relative; width: 300px; height: 600px; overflow: hidden"
	document.body.append(root)
	const surface = makeSurface(root, { os: "ios", insets: { top: 0, bottom: 0 }, back: () => {} })
	const { ui } = surface
	let tag = 0
	const node = (viewName: string, props: Record<string, unknown>, ...children: ReadonlyArray<unknown>) => {
		let made = ui.createNode((tag += 2), viewName, 1, props, {} as NativeNode)
		for (const child of children) made = ui.appendChild(made, child)
		return made
	}
	const draw = (open: boolean) => {
		const sheet = node("RCTModalHostView", { visible: true, transparent: true }, node("RCTView", { flex: 1, testID: "sheet" }))
		// a tab's screen, slid in place, above the tab bar
		const screen = node("RCTView", { position: "absolute", top: 0, left: 0, right: 0, bottom: 80, transform: [{ translateX: 0 }] }, ...(open ? [sheet] : []))
		const tabs = node("RCTView", { position: "absolute", left: 0, right: 0, bottom: 0, height: 80 })
		const set = ui.createChildSet(1)
		ui.appendChildToSet(set, screen)
		ui.appendChildToSet(set, tabs)
		ui.completeRoot(1, set)
	}
	draw(true)
	const modal = root.querySelector<HTMLElement>("[data-modal]")!
	const box = modal.getBoundingClientRect()
	const screen = root.getBoundingClientRect()
	expect([box.top, box.bottom, box.height]).toEqual([screen.top, screen.bottom, 600])
	// closed, it goes
	draw(false)
	expect(root.querySelector("[data-modal]")).toBeNull()
	surface.dispose()
})
