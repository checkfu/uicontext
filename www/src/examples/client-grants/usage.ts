import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { ClientGrants } from "../../../../src/ClientGrants.ts"
import { type ClientGrant, GrantRequest } from "../../../../src/domain/ClientGrant.ts"
import { only } from "../../../../src/Emit.ts"

const Message = UiSchema.TaggedEnum({ AskedGrant: { request: GrantRequest }, AskedRevoke: { id: Schema.String }, PutTokenAway: {} })

// the server makes the grant and its token, keeps only a digest, and answers with the token once
export const AiClients = (h: Html.H<typeof Message.Type>, grants: ReadonlyArray<ClientGrant>, now: string) =>
	ClientGrants(h, {
		props: { grants, now, appName: "Relay", url: "https://relay.example/mcp" },
		onEmit: only({ RequestedGrant: ({ request }) => Message.AskedGrant({ request }), RequestedRevoke: ({ id }) => Message.AskedRevoke({ id }), RequestedDismiss: () => Message.PutTokenAway() }),
	})
