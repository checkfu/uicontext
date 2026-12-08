import { Command } from "effect/ui"
import { Schema } from "effect"
import { ScheduleDraft, ScheduledTask } from "../../domain/Schedule.ts"
import { AppAccess, Task, WorkMode, WorkRefused } from "./domain/Work.ts"
import { Work } from "./services/Work.ts"

// The writes both hosts make, over the template's service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match` or `Command.map`.

/** A follow-up on a task. */
export class SendFollowUp extends Command.Service<SendFollowUp>()("work/SendFollowUp", {
	args: { task: Schema.String, text: Schema.String },
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, text }) => work.send(task, text)))
}

/** Answers an action with outside impact. */
export class AnswerAsk extends Command.Service<AnswerAsk>()("work/AnswerAsk", {
	args: { task: Schema.String, entry: Schema.String, choice: Schema.String },
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, entry, choice }) => work.answer(task, entry, choice)))
}

/** Sets what the agent may do in an app for good: always, ask first or never. */
export class SetAccess extends Command.Service<SetAccess>()("work/SetAccess", {
	args: { app: Schema.String, access: AppAccess },
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ app, access }) => work.setAccess(app, access)))
}

/** Lets the task use the apps it asked for, or not. */
export class GrantApps extends Command.Service<GrantApps>()("work/GrantApps", {
	args: { task: Schema.String, entry: Schema.String, allow: Schema.Boolean },
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, entry, allow }) => work.grant(task, entry, allow)))
}

export class StopTask extends Command.Service<StopTask>()("work/StopTask", { args: { task: Schema.String } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task }) => work.stop(task)))
}

export class MarkTaskRead extends Command.Service<MarkTaskRead>()("work/MarkTaskRead", { args: { task: Schema.String } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task }) => work.markRead(task)))
}

/** Hands over an outcome as a new task, without the connectors it names. */
export class StartTask extends Command.Service<StartTask>()("work/StartTask", {
	args: { text: Schema.String, mode: WorkMode, without: Schema.Array(Schema.String) },
	success: Task,
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ text, mode, without }) => work.start(text, { mode, without })))
}

export class PauseSchedule extends Command.Service<PauseSchedule>()("work/PauseSchedule", { args: { id: Schema.String, paused: Schema.Boolean } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ id, paused }) => work.pauseSchedule(id, paused)))
}

export class DeleteSchedule extends Command.Service<DeleteSchedule>()("work/DeleteSchedule", { args: { id: Schema.String } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ id }) => work.deleteSchedule(id)))
}

/** Runs a scheduled task now, as a new task. */
export class RunSchedule extends Command.Service<RunSchedule>()("work/RunSchedule", {
	args: { id: Schema.String },
	success: Task,
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ id }) => work.runSchedule(id)))
}

/** A new scheduled task, or one that repeats the task `from` names. */
export class CreateSchedule extends Command.Service<CreateSchedule>()("work/CreateSchedule", {
	args: { draft: ScheduleDraft, from: Schema.NullOr(Schema.String) },
	success: ScheduledTask,
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ draft, from }) => work.schedule(draft, from ?? undefined)))
}
