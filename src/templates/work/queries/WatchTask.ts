import { Query } from "effect/ui"
import { Schema } from "effect"
import { TaskDetail, TaskNotFound } from "../domain/Work.ts"
import { Work } from "../services/Work.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** A task's conversation, plan, browser, files and context, live: every receipt as it lands. */
export class WatchTask extends Query.StreamService<WatchTask>()("work/WatchTask", {
	args: { task: Schema.String },
	success: TaskDetail,
	error: Schema.Union([TaskNotFound, Unreachable]),
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task }) => work.task(task)))
}
