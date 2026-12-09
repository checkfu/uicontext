import { Progress, ProgressCircle } from "../../../src/native/Progress.ts"
import { screen } from "../demo.ts"

export default screen(
	(h) => Progress(h, { label: "Uploading", value: 62, tone: "success" }),
	(h) => Progress(h, { label: "Preparing", value: null }),
	(h) => ProgressCircle(h, { label: "Storage", value: 0.8, max: 1 }),
)
