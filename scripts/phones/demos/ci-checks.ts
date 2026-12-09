import { Checks } from "../../../src/native/Checks.ts"
import { padded } from "../demo.ts"

export default padded((h) => Checks(h, {
	props: {
		id: "512",
		checks: [
			{ name: "Typecheck", status: "passed", required: true, duration: 41_000 },
			{ name: "Unit tests", status: "failed", required: true, description: "2 of 318 failed", duration: 72_000 },
			{ name: "Preview deploy", status: "pending", required: false },
			{ name: "Lint", status: "passed", required: false, duration: 18_000 },
		],
		autoFix: true,
		autoMerge: false,
		can: ["rerun", "auto"],
	},
}))
