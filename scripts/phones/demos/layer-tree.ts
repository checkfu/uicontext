import { LayerTree } from "../../../src/native/canvas/LayerTree.ts"
import { canvasShapes, screen } from "../demo.ts"

export default screen((h) => LayerTree(h, {
	props: { label: "Layers", shapes: canvasShapes, selection: ["card"] },
}))
