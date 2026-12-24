import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { AdminChange, WorkspaceAdmin } from "../../../domain/WorkspaceAdmin.ts"
import { Unreachable } from "../../shared/sample.ts"
import { BotRefused } from "../domain/Bot.ts"
import { Invitation } from "../members.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

export const MembersTag = Query.Tag("bot-console/members")

/** Who's in the workspace, who's invited, and the email domain anyone may join from. */
export class GetMembers extends Query.Service<GetMembers>()("bot-console/GetMembers", {
	success: WorkspaceAdmin,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, MembersTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.members))
}

/** A change to who's here; a refusal says why. */
export class ChangeMembers extends Command.Service<ChangeMembers>()("bot-console/ChangeMembers", {
	args: { change: AdminChange },
	error: BotRefused,
	invalidates: () => [MembersTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ change }) => bots.changeMembers(change)))
}

/** What an invitation link says: where it leads, with what role, and whether it still works. */
export class GetInvitation extends Query.Service<GetInvitation>()("bot-console/GetInvitation", {
	args: { code: Schema.String },
	success: Invitation,
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads, MembersTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ code }) => bots.invitation(code)))
}

/** Joins with an invitation, under the name given. */
export class JoinWorkspace extends Command.Service<JoinWorkspace>()("bot-console/JoinWorkspace", {
	args: { code: Schema.String, name: Schema.String },
	error: BotRefused,
	invalidates: () => [MembersTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ code, name }) => bots.join(code, name)))
}

/** Reads the people again, as after a failed load. */
export const ReloadMembers = Command.make("bot-console/ReloadMembers", {}, () => Effect.as(GetMembers.invalidate(), Component.noop))
