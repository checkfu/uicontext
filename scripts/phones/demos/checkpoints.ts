import { Checkpoints } from "../../../src/native/Checkpoints.ts"
import { padded } from "../demo.ts"

export default padded((h) => Checkpoints(h, {
	props: {
		id: "export-retry",
		checkpoints: [
			{ id: "c0", turn: 0, files: 0, at: "2026-12-07T09:02:00.000Z" },
			{ id: "c1", turn: 1, prompt: "Retry the export when the storage call times out", files: 2, at: "2026-12-07T09:06:00.000Z" },
			{ id: "c2", turn: 2, prompt: "Cap it at three tries and back off between them", files: 3, at: "2026-12-07T09:11:00.000Z" },
			{ id: "c3", turn: 3, prompt: "Add a test for the third failure", files: 4, at: "2026-12-07T09:15:00.000Z" },
		],
		current: "c3",
		can: ["restore", "fork"],
		timeZone: "UTC",
	},
}))
