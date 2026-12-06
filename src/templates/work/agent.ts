import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in Work. The page's fixed tools (snapshot, query, act) reach every
// component listed in `allow`; the task tools are named shortcuts. Approvals and permissions are a
// person's: an agent can read them, and a person answers. Changing an app's access is
// consequential: the agent names the app, and a person confirms.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "work_open",
		title: "Open a task or page",
		description: "Open a task by its id, or the home (new task) or scheduled page.",
		target: { id: "work", action: "RequestedOpen" },
		input: Schema.Struct({ task: Schema.optional(Schema.String), page: Schema.optional(Schema.Literals(["home", "scheduled"])) }),
	},
	{
		name: "work_start_task",
		title: "Start a task",
		description: "Describe an outcome in plain words and start a task. Open the home page first. Mode is work (does it) or ask (only answers).",
		target: { id: "work-home", action: "RequestedStart" },
		input: Schema.Struct({ text: Schema.String, mode: Schema.optional(Schema.Literals(["work", "ask"])) }),
	},
]

export const allow = allowList({
	actions: [
		"Work.*",
		"HomePage.*",
		"TaskPage.*",
		"ScheduledPage.*",
		"ScheduleForm.*",
		"DeliverableViewer.*",
		"AppShell.*",
		"Composer.*",
	],
	tasks: tasks.map((task) => task.name),
})
