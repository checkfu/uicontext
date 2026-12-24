import { Command, Query } from "effect/ui"
import { Schema } from "effect"
import { AuditEntry } from "../../../domain/Audit.ts"
import { GrantRequest } from "../../../domain/ClientGrant.ts"
import { WorkflowsTag } from "../domain/Workflow.ts"
import { ClientRefused, ClientsTag, ClientsView } from "../domain/Clients.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The builder's grants for AI clients, and the calls that wait for a yes. */
export class ListClients extends Query.Service<ListClients>()("automation-builder/ListClients", {
	success: ClientsView,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ClientsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.clients))
}

/** What AI clients did for the builder, call by call, newest first. */
export class ListClientActivity extends Query.Service<ListClientActivity>()("automation-builder/ListClientActivity", {
	success: Schema.Array(AuditEntry),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ClientsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.clientActivity))
}

/** Makes a grant and answers with its token, once. */
export class MakeGrant extends Command.Service<MakeGrant>()("automation-builder/MakeGrant", {
	args: { request: GrantRequest },
	success: Schema.Struct({ grant: Schema.String, token: Schema.String }),
	error: ClientRefused,
	invalidates: () => [ClientsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ request }) => workflows.makeGrant(request)))
}

export class RevokeGrant extends Command.Service<RevokeGrant>()("automation-builder/RevokeGrant", {
	args: { id: Schema.String },
	error: ClientRefused,
	invalidates: () => [ClientsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.revokeGrant(id)))
}

/** Answers a waiting call; an approved one changes the workflow it names. */
export class AnswerCall extends Command.Service<AnswerCall>()("automation-builder/AnswerCall", {
	args: { id: Schema.String, choice: Schema.Literals(["approved", "declined"]) },
	error: ClientRefused,
	invalidates: () => [ClientsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, choice }) => workflows.answerCall(id, choice)))
}
