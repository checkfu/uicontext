import { Command, Query } from "effect/ui"
import { Schema } from "effect"
import { ChatWorkflow, WorkflowDraft, WorkflowFormRequest, WorkflowRun, WorkflowStage } from "../../../domain/ChatWorkflow.ts"
import { ChatRefused, MessagesTag, WorkflowsTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The workspace's workflows: trigger, steps, and whether they're on. */
export class GetWorkflows extends Query.Service<GetWorkflows>()("team-chat/GetWorkflows", {
	success: Schema.Array(ChatWorkflow), error: Unreachable, staleTime: "30 seconds", tags: [Reads, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.workflows))
}

/** Every workflow's runs, newest first. */
export class GetWorkflowRuns extends Query.Service<GetWorkflowRuns>()("team-chat/GetWorkflowRuns", {
	success: Schema.Array(WorkflowRun), error: Unreachable, staleTime: "30 seconds", tags: [Reads, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.workflowRuns))
}

/** The forms waiting on the reader. */
export class GetWorkflowForms extends Query.Service<GetWorkflowForms>()("team-chat/GetWorkflowForms", {
	success: Schema.Array(WorkflowFormRequest), error: Unreachable, staleTime: "30 seconds", tags: [Reads, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.workflowForms))
}

/** Starts a workflow here; its steps post, ask and act. */
export class RunWorkflow extends Command.Service<RunWorkflow>()("team-chat/RunWorkflow", {
	args: { conversation: Schema.String, workflow: Schema.String, id: Schema.String, at: Schema.String }, error: ChatRefused, invalidates: () => [MessagesTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (run) => chat.runWorkflow(run)))
}

/** The reader's answers to a run's form; the run goes on. */
export class AnswerWorkflowForm extends Command.Service<AnswerWorkflowForm>()("team-chat/AnswerWorkflowForm", {
	args: { run: Schema.String, answers: Schema.Record(Schema.String, Schema.String), at: Schema.String }, error: ChatRefused, invalidates: () => [MessagesTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (answer) => chat.answerWorkflowForm(answer)))
}

/** Stops a run, as skipping its form does. */
export class CancelWorkflowRun extends Command.Service<CancelWorkflowRun>()("team-chat/CancelWorkflowRun", {
	args: { run: Schema.String, at: Schema.String }, error: ChatRefused, invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (cancel) => chat.cancelWorkflowRun(cancel)))
}

/** Publishes, pauses or unpublishes a workflow. */
export class SetWorkflowStage extends Command.Service<SetWorkflowStage>()("team-chat/SetWorkflowStage", {
	args: { id: Schema.String, stage: WorkflowStage }, error: ChatRefused, invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (change) => chat.setWorkflowStage(change)))
}

/** Saves a new workflow or a change to one; `publish` turns it on. Gives its id. */
export class SaveWorkflow extends Command.Service<SaveWorkflow>()("team-chat/SaveWorkflow", {
	args: { draft: WorkflowDraft, publish: Schema.Boolean }, success: Schema.String, error: ChatRefused, invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (save) => chat.saveWorkflow(save)))
}

/** The AI drafts a workflow from a sentence; nothing is saved until the person saves it. */
export class DesignWorkflow extends Command.Service<DesignWorkflow>()("team-chat/DesignWorkflow", {
	args: { description: Schema.String }, success: WorkflowDraft, error: ChatRefused,
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ description }) => chat.designWorkflow(description)))
}
