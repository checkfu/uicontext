import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { AssistAsk, AssistDraft, AssistSettle, AssistTag } from "../domain/Assist.ts"
import { DocumentsTag } from "../domain/Documents.ts"
import { ReleasesTag } from "../domain/Releases.ts"
import { IssueRefused, IssuesTag } from "../domain/Issue.ts"
import { WorkspaceTag } from "../domain/Workspace.ts"
import { Assist } from "../services/Assist.ts"
import { Unreachable } from "../../shared/sample.ts"

/** The reader's drafts nobody settled yet, newest first: My AI drafts. Read once on arrival, so a draft
 * settled on the page stays in view until it's closed. */
export class LoadDrafts extends Command.Service<LoadDrafts>()("issue-tracker/LoadDrafts", {
	args: {},
	success: Schema.Array(AssistDraft),
	error: Unreachable,
}) {
	static readonly layer = this.toLayer(Assist.useSync((assist) => () => assist.drafts))
}

/** Asks the AI for a draft from a page; answers it, still being written. */
export class AskAssist extends Command.Service<AskAssist>()("issue-tracker/AskAssist", {
	args: AssistAsk.fields,
	success: AssistDraft,
	error: IssueRefused,
	invalidates: () => [AssistTag],
}) {
	static readonly layer = this.toLayer(Assist.useSync((assist) => (ask) => assist.ask(ask)))
}

/** A draft as it stands, a moment after the last look: the page reads it again until it's all in. */
export class ReadDraft extends Command.Service<ReadDraft>()("issue-tracker/ReadDraft", {
	args: { id: Schema.String },
	success: AssistDraft,
	error: Schema.Union([IssueRefused, Unreachable]),
}) {
	static readonly layer = this.toLayer(Assist.useSync((assist) => ({ id }) => Effect.andThen(Effect.sleep("250 millis"), assist.draft(id))))
}

/** Stops the writer: what it wrote so far is the draft. */
export class StopDraft extends Command.Service<StopDraft>()("issue-tracker/StopDraft", {
	args: { id: Schema.String },
	error: IssueRefused,
}) {
	static readonly layer = this.toLayer(Assist.useSync((assist) => ({ id }) => assist.stop(id)))
}

/** Puts a draft where the person picked; answers where it went. */
export class SettleDraft extends Command.Service<SettleDraft>()("issue-tracker/SettleDraft", {
	args: AssistSettle.fields,
	success: Schema.String,
	error: IssueRefused,
	invalidates: () => [AssistTag, IssuesTag, WorkspaceTag, DocumentsTag, ReleasesTag],
}) {
	static readonly layer = this.toLayer(Assist.useSync((assist) => (settle) => assist.settle(settle)))
}

/** A thumb on a draft; null takes it back. */
export class RateDraft extends Command.Service<RateDraft>()("issue-tracker/RateDraft", {
	args: { id: Schema.String, rating: Schema.NullOr(Schema.Literals(["up", "down"])) },
	error: IssueRefused,
}) {
	static readonly layer = this.toLayer(Assist.useSync((assist) => ({ id, rating }) => assist.rate(id, rating)))
}

export class DiscardDraft extends Command.Service<DiscardDraft>()("issue-tracker/DiscardDraft", {
	args: { id: Schema.String },
	error: IssueRefused,
	invalidates: () => [AssistTag],
}) {
	static readonly layer = this.toLayer(Assist.useSync((assist) => ({ id }) => assist.discard(id)))
}
