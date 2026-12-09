import { RunPolicy } from "../../../src/native/RunPolicy.ts"
import { padded } from "../demo.ts"

export default padded((h) => RunPolicy(h, {
	props: { label: "Lead intake's runs", policy: { retries: 2, pauseAfter: 5, budget: 200, unit: "tasks" }, paused: "Turned off after 5 failed runs in a row. Fix the step, then turn it on." },
}))
