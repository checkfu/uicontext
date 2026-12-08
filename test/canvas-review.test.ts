import { describe, expect, it } from "vitest"
import { CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, reduce } from "../src/canvas/Viewport.core.ts"

const model: CanvasViewportModel = {
	camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
	editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
}
const props: CanvasViewportProps = { label: "Page", shapes: [], selection: [], tool: "select", proposals: ["a"] }

describe("reviewing an agent's proposals", () => {
	it("asks to keep or discard a proposed layer", () => {
		expect(reduce(props, model, CanvasViewportMessage.ReviewedProposal({ id: "a", keep: true })).events).toEqual([{ _tag: "RequestedReview", id: "a", keep: true }])
		expect(reduce(props, model, CanvasViewportMessage.ReviewedProposal({ id: "a", keep: false })).events).toEqual([{ _tag: "RequestedReview", id: "a", keep: false }])
	})

	it("ignores layers nobody proposed, and viewers", () => {
		expect(reduce(props, model, CanvasViewportMessage.ReviewedProposal({ id: "b", keep: true })).events).toEqual([])
		expect(reduce({ ...props, can: ["comment"] }, model, CanvasViewportMessage.ReviewedProposal({ id: "a", keep: false })).events).toEqual([])
	})
})
