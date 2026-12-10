import type { NativeNode } from "@effect/ui-native/NativeHost"
import { afterEach, expect, it } from "vitest"
import { makeSurface } from "../../www/src/phone/fabric.ts"

// The phone preview at a larger system text size (`?textScale=1.4`): text grows as a phone's does,
// up to a text's own cap (`maxFontSizeMultiplier`), and text that opts out (`allowFontScaling: false`,
// such as a design's canvas) keeps its size. A text box's words grow with it.

let root: HTMLElement | undefined
afterEach(() => root?.remove())

it("draws text at the reader's text size, unless the text opts out", () => {
	root = document.createElement("div")
	document.body.append(root)
	const surface = makeSurface(root, { os: "ios", insets: { top: 0, bottom: 0 }, back: () => {}, fontScale: 1.5 })
	const { ui } = surface
	let tag = 0
	const text = (props: Record<string, unknown>) => ui.appendChild(ui.createNode((tag += 2), "RCTText", 1, props, {} as NativeNode), ui.createNode((tag += 2), "RCTRawText", 1, { text: "Hi" }, {} as NativeNode))
	const set = ui.createChildSet(1)
	ui.appendChildToSet(set, text({ testID: "sized", fontSize: 16, lineHeight: 20 }))
	ui.appendChildToSet(set, text({ testID: "fixed", fontSize: 16, allowFontScaling: false }))
	ui.appendChildToSet(set, text({ testID: "plain" }))
	ui.appendChildToSet(set, text({ testID: "capped", fontSize: 10, maxFontSizeMultiplier: 1.2 }))
	ui.appendChildToSet(set, ui.createNode((tag += 2), "RCTSinglelineTextInputView", 1, { testID: "field", fontSize: 16 }, {} as NativeNode))
	ui.completeRoot(1, set)
	const size = (id: string) => getComputedStyle(root!.querySelector(`[data-testid="${id}"]`)!)
	expect([size("sized").fontSize, size("sized").lineHeight]).toEqual(["24px", "30px"])
	expect(size("fixed").fontSize).toBe("16px")
	expect(size("plain").fontSize).toBe("21px")
	expect(size("capped").fontSize).toBe("12px")
	expect(size("field").fontSize).toBe("24px")
	surface.dispose()
})
