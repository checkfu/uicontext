import { ClientGrants } from "../../../src/native/ClientGrants.ts"
import { padded } from "../demo.ts"

export default padded((h) => ClientGrants(h, {
	props: {
		now: "2026-11-30T13:45:00.000Z", appName: "Relay", url: "https://relay.example/mcp",
		grants: [
			{ id: "g2", client: "Editor on my laptop", level: 2, reach: [], issuedAt: "2026-11-24T16:30:00Z", expiresAt: "2026-12-24T16:30:00Z", lastUsedAt: "2026-11-30T11:02:00Z" },
			{ id: "g1", client: "Quarter-end script", level: 1, reach: ["Invoice won deals"], issuedAt: "2026-09-30T08:00:00Z", expiresAt: "2026-10-31T08:00:00Z" },
		],
	},
}))
