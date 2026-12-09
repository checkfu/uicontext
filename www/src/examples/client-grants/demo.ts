import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema } from "effect"
import { ClientGrants } from "../../../../src/ClientGrants.ts"
import { ClientGrant, GrantRequest } from "../../../../src/domain/ClientGrant.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"

// Grants for outside AI clients. Make one and its token shows once; Done puts it away. Revoke asks
// first, then ends the grant at once.

const styles = stylex.create({ frame: { inlineSize: "min(100%, 36rem)" } })

const now = "2026-11-30T13:45:00.000Z"
const Message = UiSchema.TaggedEnum({ Asked: { request: GrantRequest }, Revoked: { id: Schema.String }, PutAway: {} })

export const AiClientGrants = Html.component({
	name: "AiClientGrants",
	model: Schema.Struct({ grants: Schema.Array(ClientGrant), made: Schema.NullOr(Schema.Struct({ client: Schema.String, token: Schema.Redacted(Schema.String) })), n: Schema.Number }),
	message: Message,
}).make({
	init: () => ({
		n: 1,
		made: null,
		grants: [
			{ id: "g2", client: "Editor on my laptop", level: 2, reach: [], issuedAt: "2026-11-24T16:30:00Z", expiresAt: "2026-12-24T16:30:00Z", lastUsedAt: "2026-11-30T11:02:00Z" },
			{ id: "g1", client: "Quarter-end script", level: 1, reach: ["Invoice won deals"], issuedAt: "2026-09-30T08:00:00Z", expiresAt: "2026-10-31T08:00:00Z" },
		],
	}),
	update: {
		Asked: ($, { request }) => $.evolve({
			n: $.model.n + 1,
			made: { client: request.client, token: Redacted.make(`wf_demo_${$.model.n}k9Xq7mPz`) },
			grants: [{ id: `new-${$.model.n}`, client: request.client, level: request.level, reach: request.reach, issuedAt: now, expiresAt: new Date(Date.parse(now) + request.lifetime).toISOString() }, ...$.model.grants],
		}),
		Revoked: ($, { id }) => $.evolve({ grants: $.model.grants.map((g) => (g.id === id ? { ...g, expiresAt: now } : g)) }),
		PutAway: ($) => $.evolve({ made: null }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(ClientGrants(h, {
			props: { grants: model.grants, now, appName: "Relay", url: "https://relay.example/mcp", made: model.made },
			onEmit: only({ RequestedGrant: ({ request }) => Message.Asked({ request }), RequestedRevoke: ({ id }) => Message.Revoked({ id }), RequestedDismiss: () => Message.PutAway() }),
		})),
})

export const example = { title: "AI clients" }
