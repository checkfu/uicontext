import { Delegation } from "../../../src/native/Delegation.ts"
import { padded } from "../demo.ts"

export default padded((h) => Delegation(h, {
	props: {
		id: "ENG-42",
		agent: { id: "scout", name: "Scout", kind: "agent" },
		can: ["delegate", "prompt", "stop"],
		session: {
			id: "s1",
			status: "running",
			now: "Rounding the tax per line",
			plan: [
				{ id: "p1", label: "Reproduce the wrong total", status: "done" },
				{ id: "p2", label: "Fix the rounding", status: "in-progress" },
				{ id: "p3", label: "Open a pull request", status: "not-started" },
			],
			steps: [
				{ id: "t1", title: "Read checkout/total.ts", status: "succeeded", duration: "0.4s" },
				{ id: "t2", title: "Ran the checkout tests", status: "failed", duration: "4.1s", error: "2 tests failed: totals off by a cent" },
				{ id: "t3", title: "Round each line before the sum", status: "succeeded", fromPerson: true },
			],
		},
	},
}))
