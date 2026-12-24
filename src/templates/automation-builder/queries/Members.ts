import { Command, Query } from "effect/ui"
import { AdminChange, MembersRefused, MembersTag, WorkspaceAdmin } from "../domain/Members.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Who's in the workspace, who's invited, and the email domain anyone may join from. */
export class GetMembers extends Query.Service<GetMembers>()("automation-builder/GetMembers", {
	success: WorkspaceAdmin,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, MembersTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.members))
}

/** A change to who's here; a refusal says why. */
export class ChangeMembers extends Command.Service<ChangeMembers>()("automation-builder/ChangeMembers", {
	args: { change: AdminChange },
	error: MembersRefused,
	invalidates: () => [MembersTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ change }) => workflows.changeMembers(change)))
}
