import { HeldRuns } from "../../../src/native/HeldRuns.ts"
import { padded } from "../demo.ts"

export default padded((h) => HeldRuns(h, {
	props: { count: 3, reason: "They arrived while the workflow was off.", oldest: "yesterday" },
}))
