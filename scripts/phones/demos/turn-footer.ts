import { TurnFooter } from "../../../src/native/TurnFooter.ts"
import { padded } from "../demo.ts"

export default padded((h, s) => TurnFooter(h, {
	key: "turn-3", elapsed: 134_000, at: "2026-12-07T09:41:00.000Z", timeZone: "UTC", model: "Large", tokens: 48_200, cost: 0.86,
	files: [
		{ path: "src/webhooks/send.ts", additions: 24, deletions: 9 },
		{ path: "src/webhooks/retry.ts", additions: 61, deletions: 0 },
		{ path: "test/webhooks/send.test.ts", additions: 18, deletions: 2 },
		{ path: "src/config/defaults.ts", additions: 2, deletions: 1 },
		{ path: "README.md", additions: 4, deletions: 0 },
	],
	copy: "Retries now back off from one second to five minutes.",
	quoted: s.set("quoted")(true),
	branched: s.set("branched")(true),
	rating: ((r) => (r === "up" || r === "down" ? r : undefined))(s.get("rating", "")),
	rated: (rating) => s.set("rating")(rating === "none" ? undefined : rating),
}))
