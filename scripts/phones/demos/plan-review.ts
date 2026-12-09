import { PlanReview } from "../../../src/native/PlanReview.ts"
import { padded } from "../demo.ts"

export default padded((h) => PlanReview(h, {
	props: {
		id: "export-retry",
		summary: "Make the nightly export survive a slow storage call.",
		steps: ["Read how the export job calls storage today", "Retry a timed-out upload three times, waiting longer each time", "Add a test for the third failure", "Run the typecheck and the export tests"],
		state: "proposed",
		can: ["answer"],
	},
}))
