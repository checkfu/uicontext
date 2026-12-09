import { ChangeSummary } from "../../../src/native/ChangeSummary.ts"
import { padded } from "../demo.ts"

export default padded((h) => ChangeSummary(h, { props: { id: "turn-3", files: [
			{ path: "src/webhooks/send.ts", additions: 24, deletions: 9 },
			{ path: "src/webhooks/retry.ts", additions: 61, deletions: 0, status: "added" },
			{ path: "test/webhooks/send.test.ts", additions: 18, deletions: 2, unseen: true },
			{ path: "src/config/defaults.ts", additions: 2, deletions: 1 },
			{ path: "README.md", additions: 4, deletions: 0 },
		] } }))
