import { Query } from "effect/ui"
import { Schema } from "effect"
import { ApprovalField, ApprovalState } from "../../../domain/Approval.ts"
import { ClientGrant } from "../../../domain/ClientGrant.ts"

// Outside AI clients that act for the builder: the grants that let them, and the calls that can't
// be put back, which wait here for a yes. The grant rules are the kit's (domain/ClientGrant.ts).

export const ClientsTag = /* @__PURE__ */ Query.Tag("automation-builder/clients")

export class ClientRefused extends Schema.TaggedError<ClientRefused>()("ClientRefused", { reason: Schema.String }) {}

/** A call a client made that waits for the builder's yes: publish, turn off, delete. */
export const ClientCall = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	grant: Schema.String,
	client: Schema.String,
	/** the tool it called: "publish_workflow" */
	tool: Schema.String,
	/** the workflow it acts on, if any */
	workflow: Schema.optional(Schema.String),
	/** what it wants, in words: "Publish version 5 of Lead intake" */
	title: Schema.String,
	fields: Schema.Array(ApprovalField),
	/** ISO 8601 */
	at: Schema.String,
	state: ApprovalState,
})
export type ClientCall = typeof ClientCall.Type

export const ClientsView = /* @__PURE__ */ Schema.Struct({
	grants: Schema.Array(ClientGrant),
	calls: Schema.Array(ClientCall),
})
export type ClientsView = typeof ClientsView.Type

/** Where clients reach this workspace. */
export const CLIENT_URL = "https://relay.example/mcp"
