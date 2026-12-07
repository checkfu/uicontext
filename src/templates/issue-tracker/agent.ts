import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in the issue tracker. The page's three fixed tools (snapshot, query,
// act) reach every component listed in `allow`; the task tools below are named shortcuts for the
// things people ask an agent most. Every action runs through the same `update` a click does.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "issue_tracker_create_issue",
		title: "Create an issue",
		description: "Create an issue. Team is web, plat or mob; status backlog, todo, started, review or done; priority urgent, high, medium or low; assignee a person's id, such as kwame or elliot.",
		target: { id: "issue-tracker", action: "RequestedCreateIssue" },
		input: Schema.Struct({
			title: Schema.String,
			team: Schema.optional(Schema.String),
			status: Schema.optional(Schema.String),
			priority: Schema.optional(Schema.String),
			assignee: Schema.optional(Schema.String),
		}),
	},
	{
		name: "issue_tracker_open_issue",
		title: "Open an issue",
		description: "Open an issue's page by its key, such as WEB-42.",
		target: { id: "issue-tracker", action: "RequestedOpenIssue" },
		input: Schema.Struct({ id: Schema.String }),
	},
	{
		name: "issue_tracker_open_view",
		title: "Show a saved view",
		description: "Show a saved view: all, active, backlog, board, timeline or urgent-bugs.",
		target: { id: "issue-tracker", action: "RequestedOpenView" },
		input: Schema.Struct({ view: Schema.String }),
	},
]

export const allow = allowList({
	actions: [
		"IssueTracker.*",
		"IssuesPage.*",
		"AppShell.*",
		"RecordList.*",
		"Board.*",
		"Timeline.*",
		"ViewToolbar.*",
		"Detail.*",
		"Inbox.*",
	],
	tasks: tasks.map((task) => task.name),
})
