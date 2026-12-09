import { SharingPolicy } from "../../domain/ConnectionSharing.ts"
import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { ApprovalGone, ApprovalRequest, RecordSend, ApprovalsTag, AssistantTag, ConnectionsTag, NeverPublished, NotReadyToPublish, RunFix, RunsTag, Step, StepTest, Workflow, WorkflowNotFound, WorkflowsTag, Workspace, WorkspaceTag, Folder, FolderChange, FoldersTag, NotAllowed, TemplateInput, TemplateRefused, TemplatesTag, WorkflowTemplate } from "./domain/Workflow.ts"
import { RunSummary } from "../../domain/Run.ts"
import { StandingRequest } from "../../domain/StandingApproval.ts"
import { Connection } from "./domain/Apps.ts"
import { Workflows } from "./services/Workflows.ts"
import { GetWorkflow } from "./queries/GetWorkflow.ts"
import { RunPolicy } from "../../domain/RunPolicy.ts"
import { AssistantMode } from "../../blocks/AssistantPanel.core.ts"

// The writes both hosts make, over the template's service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match` or `Command.map`.

/** Takes back a yes you gave a workflow to change things through your account, or gives it again. */
export class SetStanding extends Command.Service<SetStanding>()("automation-builder/SetStanding", {
	args: { key: Schema.String, on: Schema.Boolean },
	success: Schema.Void,
	error: NotAllowed,
	invalidates: () => [ConnectionsTag, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ key, on }) => workflows.setStanding(key, on)))
}

/** Gives a yes again, fresh, limited to so many runs or days. */
export class LimitStanding extends Command.Service<LimitStanding>()("automation-builder/LimitStanding", {
	args: { key: Schema.String, uses: Schema.optional(Schema.Number), days: Schema.optional(Schema.Number) },
	success: Schema.Void,
	error: NotAllowed,
	invalidates: () => [ConnectionsTag, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ key, uses, days }) => workflows.limitStanding(key, uses, days)))
}

/** Answers a published version's request for your yes to use your account. */
export class AnswerYes extends Command.Service<AnswerYes>()("automation-builder/AnswerYes", {
	args: { id: Schema.String, choice: Schema.Literals(["approved", "declined"]), at: Schema.String, days: Schema.optional(Schema.Number) },
	success: StandingRequest,
	error: ApprovalGone,
	invalidates: () => [ApprovalsTag, ConnectionsTag, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, choice, at, days }) => workflows.answerYes(id, choice, at, days)))
}

/** Turns a published workflow on or off. */
export class SetWorkflowOn extends Command.Service<SetWorkflowOn>()("automation-builder/SetWorkflowOn", {
	args: { id: Schema.String, on: Schema.Boolean },
	success: Workflow,
	error: Schema.Union([WorkflowNotFound, NeverPublished]),
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, on }) => workflows.setOn(id, on)))
}

/** Keeps a workflow's run policy: retries, turning off after failures, a budget per run, and whether the assistant proposes fixes. */
export class SetRunPolicy extends Command.Service<SetRunPolicy>()("automation-builder/SetRunPolicy", {
	args: { id: Schema.String, policy: RunPolicy },
	success: Workflow,
	error: WorkflowNotFound,
	invalidates: () => [WorkflowsTag, AssistantTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, policy }) => workflows.update(id, { policy })))
}

/** Runs one again from the start with its trigger's data changed; the new run. */
export class ReplayWithChanges extends Command.Service<ReplayWithChanges>()("automation-builder/ReplayWithChanges", {
	args: { id: Schema.String, run: Schema.String, values: Schema.Record(Schema.String, Schema.String), at: Schema.String },
	success: RunSummary,
	error: WorkflowNotFound,
	invalidates: () => [RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, run, values, at }) => workflows.replayWith(id, run, values, at)))
}

/** Runs every event a workflow held while it was off; the new runs. */
export class RunHeld extends Command.Service<RunHeld>()("automation-builder/RunHeld", {
	args: { id: Schema.String, at: Schema.String },
	success: Schema.Array(RunSummary),
	error: WorkflowNotFound,
	invalidates: () => [RunsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, at }) => workflows.runHeld(id, at)))
}

/** Runs a published workflow once for each record, as if its trigger had just seen it; what became of them. */
export class SendRecords extends Command.Service<SendRecords>()("automation-builder/SendRecords", {
	args: { id: Schema.String, records: Schema.Array(Schema.Record(Schema.String, Schema.String)), at: Schema.String },
	success: RecordSend,
	error: Schema.Union([WorkflowNotFound, NeverPublished]),
	invalidates: () => [RunsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, records, at }) => workflows.send(id, records, at)))
}

/** Drops the events a workflow held; they won't run. */
export class DiscardHeld extends Command.Service<DiscardHeld>()("automation-builder/DiscardHeld", {
	args: { id: Schema.String },
	success: Schema.Void,
	error: WorkflowNotFound,
	invalidates: () => [RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.discardHeld(id)))
}

/** Replaces a workflow's trigger address; the old one stops working. */
export class NewTriggerAddress extends Command.Service<NewTriggerAddress>()("automation-builder/NewTriggerAddress", {
	args: { id: Schema.String },
	success: Workflow,
	error: WorkflowNotFound,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.newAddress(id)))
}

/** Signs in to an app: a new account, or `account` again when its sign-in expired. */
export class ConnectApp extends Command.Service<ConnectApp>()("automation-builder/ConnectApp", {
	args: { app: Schema.String, account: Schema.NullOr(Schema.String) },
	success: Connection,
	invalidates: () => [ConnectionsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ app, account }) => workflows.connect(app, account)))
}

/** Signs out of an account; steps that used it need another. */
export class DisconnectAccount extends Command.Service<DisconnectAccount>()("automation-builder/DisconnectAccount", {
	args: { account: Schema.String },
	success: Schema.Void,
	error: NotAllowed,
	invalidates: () => [ConnectionsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ account }) => workflows.disconnect(account)))
}

/** Shares one of your connections with the workspace, or takes it back; a refusal says why. */
export class ShareConnection extends Command.Service<ShareConnection>()("automation-builder/ShareConnection", {
	args: { account: Schema.String, shared: Schema.Boolean },
	success: Connection,
	error: NotAllowed,
	invalidates: () => [ConnectionsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ account, shared }) => workflows.shareConnection(account, shared)))
}

/** Who may share a connection with the workspace; owners and admins choose. */
export class SetSharing extends Command.Service<SetSharing>()("automation-builder/SetSharing", {
	args: { sharing: SharingPolicy },
	success: Workspace,
	error: NotAllowed,
	invalidates: () => [WorkspaceTag, ConnectionsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ sharing }) => workflows.setSharing(sharing)))
}

/** Shares a folder, changes someone's access in it, or what everyone gets. */
export class ShareFolder extends Command.Service<ShareFolder>()("automation-builder/ShareFolder", {
	args: { id: Schema.String, change: FolderChange },
	success: Folder,
	error: NotAllowed,
	invalidates: () => [FoldersTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, change }) => workflows.shareFolder(id, change)))
}

/** Pauses every workflow: nothing new starts until someone resumes them. */
/** Turns an app off for every workflow, or allows it again. */
export class SetAppBlocked extends Command.Service<SetAppBlocked>()("automation-builder/SetAppBlocked", {
	args: { app: Schema.String, blocked: Schema.Boolean },
	success: Workspace,
	error: NotAllowed,
	invalidates: () => [WorkspaceTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ app, blocked }) => workflows.setAppBlocked(app, blocked)))
}

export class PauseAll extends Command.Service<PauseAll>()("automation-builder/PauseAll", {
	args: { reason: Schema.String, at: Schema.String },
	success: Workspace,
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ reason, at }) => workflows.pauseAll(reason, at)))
}

/** Resumes every workflow, each to its own on or off. */
export class ResumeAll extends Command.Service<ResumeAll>()("automation-builder/ResumeAll", {
	args: { at: Schema.String },
	success: Workspace,
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ at }) => workflows.resumeAll(at)))
}

/** Answers an approval; its run continues from the step, or stops when declined. */
export class DecideApproval extends Command.Service<DecideApproval>()("automation-builder/DecideApproval", {
	args: { id: Schema.String, choice: Schema.Literals(["approved", "declined"]), at: Schema.String },
	success: ApprovalRequest,
	error: Schema.Union([ApprovalGone, WorkflowNotFound]),
	invalidates: () => [ApprovalsTag, RunsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, choice, at }) => workflows.decide(id, choice, at)))
}

/** Makes a draft from a template in a folder; each step still needs its test before publishing. */
/** Saves a workflow's steps as a team template, without accounts or tests. */
export class SaveAsTemplate extends Command.Service<SaveAsTemplate>()("automation-builder/SaveAsTemplate", {
	args: { id: Schema.String, input: TemplateInput, at: Schema.String },
	success: WorkflowTemplate,
	error: TemplateRefused,
	invalidates: () => [TemplatesTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, input, at }) => workflows.saveAsTemplate(id, input, at)))
}

/** Removes a team template. */
export class RemoveTemplate extends Command.Service<RemoveTemplate>()("automation-builder/RemoveTemplate", {
	args: { template: Schema.String },
	success: Schema.Void,
	error: TemplateRefused,
	invalidates: () => [TemplatesTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ template }) => workflows.removeTemplate(template)))
}

export class UseTemplate extends Command.Service<UseTemplate>()("automation-builder/UseTemplate", {
	args: { template: Schema.String, folder: Schema.String },
	success: Workflow,
	invalidates: () => [WorkflowsTag],
}) {
	// the templates come from the same service, so a missing one is a bug
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ template, folder }) => Effect.orDie(workflows.useTemplate(template, folder))))
}

/** A new draft with these steps: a copy of a workflow, or one read from a file. Answers the draft. */
export class MakeWorkflow extends Command.Service<MakeWorkflow>()("automation-builder/MakeWorkflow", {
	// without steps the workflow starts with a trigger to set up
	args: { title: Schema.String, description: Schema.String, folder: Schema.optional(Schema.String), steps: Schema.optional(Schema.Array(Step)) },
	success: Workflow,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ title, description, folder, steps }) => workflows.create({ title, description, folder, steps })))
}

/** Saves a workflow's steps as the person edits them, in order; the workflow shows them at once. */
export class SaveSteps extends Command.Service<SaveSteps>()("automation-builder/SaveSteps", {
	args: { id: Schema.String, steps: Schema.Array(Step) },
	success: Schema.Void,
	mode: "queue",
	optimistic: ({ id, steps }) => [GetWorkflow.patch({ id }, (w) => ({ ...w, steps }))],
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, steps }) => workflows.saveSteps(id, steps).pipe(Effect.orDie, Effect.asVoid)))
}

/** Saves the steps, then tests one with the sample data. */
export class TestStep extends Command.Service<TestStep>()("automation-builder/TestStep", {
	args: { id: Schema.String, step: Schema.String, steps: Schema.Array(Step), at: Schema.String },
	success: StepTest,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, step, steps, at }) =>
		workflows.saveSteps(id, steps).pipe(Effect.andThen(workflows.testStep(id, step, at)), Effect.orDie)))
}

/** Saves the steps and publishes them as the live version; refused with the steps not ready. */
export class PublishWorkflow extends Command.Service<PublishWorkflow>()("automation-builder/PublishWorkflow", {
	args: { id: Schema.String, steps: Schema.Array(Step), note: Schema.String, at: Schema.String },
	success: Workflow,
	error: NotReadyToPublish,
	invalidates: () => [WorkflowsTag],
}) {
	// the workflow comes from the same service, so a missing one is a bug
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, steps, note, at }) =>
		workflows.saveSteps(id, steps).pipe(Effect.andThen(workflows.publish(id, note, at)), Effect.catchTag("WorkflowNotFound", Effect.die))))
}

/** Replaces a workflow's draft with a published version's steps; the live version keeps running. */
export class RestoreVersion extends Command.Service<RestoreVersion>()("automation-builder/RestoreVersion", {
	args: { id: Schema.String, version: Schema.Number },
	success: Schema.Void,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, version }) => workflows.restore(id, version).pipe(Effect.orDie, Effect.asVoid)))
}

/** Asks the workflow's assistant; its reply and any proposed changes come back through GetAssistant. */
export class AskAssistant extends Command.Service<AskAssistant>()("automation-builder/AskAssistant", {
	args: { id: Schema.String, text: Schema.String, mode: AssistantMode, at: Schema.String },
	success: Schema.Void,
	invalidates: () => [AssistantTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, ...ask }) => workflows.ask(id, ask).pipe(Effect.orDie, Effect.asVoid)))
}

/** Accepts, undoes or turns down the assistant's proposed changes. */
export class AnswerAssistant extends Command.Service<AnswerAssistant>()("automation-builder/AnswerAssistant", {
	args: { id: Schema.String, answer: Schema.Literals(["accept", "undo", "dismiss"]), changes: Schema.Array(Schema.String), request: Schema.String },
	success: Schema.Void,
	mode: "queue",
	invalidates: () => [AssistantTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, answer, changes }) => workflows.answer(id, answer, changes).pipe(Effect.orDie, Effect.asVoid)))
}

/** Accepts or dismisses the assistant's fix for a failed run; a replay answers with the new run. */
export class AnswerFix extends Command.Service<AnswerFix>()("automation-builder/AnswerFix", {
	args: { id: Schema.String, fix: Schema.String, answer: Schema.Literals(["accept", "dismiss"]), run: Schema.String, at: Schema.String },
	success: Schema.Struct({ fix: RunFix, run: Schema.NullOr(Schema.String) }),
	error: WorkflowNotFound,
	invalidates: () => [AssistantTag, WorkflowsTag, RunsTag, ConnectionsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, fix, answer, run, at }) => workflows.answerFix(id, fix, answer, run, at)))
}
