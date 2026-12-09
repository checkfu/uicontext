import { Properties } from "../../../src/native/canvas/Properties.ts"
import { applyChanges, type Shape as CanvasShape } from "../../../src/canvas/Scene.ts"
import { canvasShapes, padded } from "../demo.ts"

// the card picked on the canvas: each edit applies to the scene the screen keeps
export default padded((h, s) => {
	const shapes = s.get<ReadonlyArray<CanvasShape>>("shapes", canvasShapes)
	return Properties(h, { shapes, selection: ["card"], palette: ["#5B5BD6", "#E5484D", "#30A46C", "#F5D90A", "#18181B"], onChange: (changes) => s.to("shapes", applyChanges(shapes, changes)) })
})
