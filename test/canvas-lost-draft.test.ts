import { describe, expect, it } from "vitest"
import { CanvasViewportEvents, CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, reduce } from "../src/canvas/Viewport.core.ts"

// A note someone else removed while it was being typed in took the words with it, and nothing said so.

const model: CanvasViewportModel = {
	camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
	editing: "gone", draft: "half a thought", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
}
const props: CanvasViewportProps = { label: "Board", shapes: [], selection: [], tool: "select" }

describe("a shape taken away while it's typed in", () => {
	it("hands the app the words, and says nothing when there were none", () => {
		const end = (text: string) => reduce(props, reduce(props, model, CanvasViewportMessage.UpdatedDraft({ text })).model, CanvasViewportMessage.FinishedDraft())
		expect(end("half a thought").events).toEqual([CanvasViewportEvents.LostDraft({ text: "half a thought" })])
		expect(end("half a thought").model.editing).toBeNull()
		expect(end("  ").events).toEqual([])
		// opened and never typed in: the draft is only what the shape said
		expect(reduce(props, model, CanvasViewportMessage.FinishedDraft()).events).toEqual([])
	})
})
