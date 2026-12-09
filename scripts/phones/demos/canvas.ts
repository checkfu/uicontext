import { CanvasViewport } from "../../../src/native/canvas/Viewport.ts"
import { Toolbar as CanvasToolbar } from "../../../src/native/canvas/Toolbar.ts"
import { designTools } from "../../../src/canvas/tools.ts"
import { canvasShapes, none, scene } from "../demo.ts"

export default scene((h) => h.view.style({ flex: 1 }).children(
	h.view.style({ flex: 1 }).children(CanvasViewport(h, {
		props: { label: "Home", shapes: canvasShapes.map((s) => ({ ...s, x: s.x + 24, y: s.y + 40 })), selection: ["card"], tool: "select", peers: [{ id: "ana", name: "Ana", color: "#E5484D", cursor: { x: 240, y: 300 } }] },
	})),
	CanvasToolbar(h, { tool: "select", groups: designTools, onToolChange: none }),
))
