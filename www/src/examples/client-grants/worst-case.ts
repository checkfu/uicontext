import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ClientGrants } from "../../../../src/ClientGrants.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { longTitle } from "../_shared/worst-data.ts"

const styles = stylex.create({ stack: { display: "grid", gap: space.xl, inlineSize: "min(100%, 30rem)" } })

const now = "2026-11-30T13:45:00.000Z"

// a client name with nowhere to break, a dozen places, an ended grant, and a refusal
export const ClientGrantsWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.stack)).children(ClientGrants(h, {
		key: "worst",
		props: {
			now, appName: "Relay", url: "https://relay.example/mcp",
			outcome: { _tag: "Refused", request: "g-long", reason: "Only the person who made a grant can revoke it. Ask Christopher Alexander Montgomery III." },
			grants: [
				{ id: "g-long", client: `Assistant_${"x".repeat(60)}`, level: 3, reach: Array.from({ length: 12 }, (_, i) => `${longTitle.slice(0, 24)} ${i + 1}`), issuedAt: "2026-11-29T09:00:00Z", expiresAt: "2026-11-30T14:05:00Z", lastUsedAt: "2026-11-30T13:44:30Z", calls: 120_394 },
				{ id: "g-ended", client: "Quarter-end script", level: 1, reach: [], issuedAt: "2025-09-30T08:00:00Z", expiresAt: "2025-10-31T08:00:00Z" },
			],
		},
	}))

export const example = { title: "Worst case" }
