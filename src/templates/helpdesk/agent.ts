import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"
import { QueueView } from "./domain/Helpdesk.ts"

// What a browser agent may do in the helpdesk. The page's three fixed tools (snapshot, query, act)
// reach every component listed in `allow`; the task tools below are named shortcuts for what people
// ask an agent most. Every action runs through the same `update` a click does, so a reply an agent
// sends shows in the conversation, and a solve offers Undo, as if a person did it.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "helpdesk_open_ticket",
		title: "Open a ticket",
		description: "Open a ticket by its number, such as 4820.",
		target: { id: "helpdesk", action: "RequestedOpenTicket" },
		input: Schema.Struct({ id: Schema.String }),
	},
	{
		name: "helpdesk_open_view",
		title: "Open a queue view",
		description: "Show a view of the queue: unassigned, mine, open, breaching (past an SLA target), pending or solved.",
		target: { id: "helpdesk", action: "RequestedOpenView" },
		input: Schema.Struct({ view: QueueView }),
	},
	{
		name: "helpdesk_open_screen",
		title: "Open a screen",
		description: "Open the queue, customers, orgs, articles (the knowledge base), reports or settings.",
		target: { id: "helpdesk", action: "RequestedOpenScreen" },
		input: Schema.Struct({ screen: Schema.Literals(["queue", "customers", "orgs", "articles", "reports", "settings"]) }),
	},
]

export const allow = allowList({
	actions: [
		"Helpdesk.*",
		"QueuePage.*",
		"TicketPage.*",
		"CustomersPage.*",
		"OrgsPage.*",
		"ArticlesPage.*",
		"ArticlePage.*",
		"ReportsPage.*",
		"SettingsPage.*",
		"AppShell.*",
		"RecordList.*",
		"Picker.*",
		"Composer.*",
		"Suggestion.*",
		"Approval.*",
		"CommandMenu.*",
	],
	tasks: tasks.map((task) => task.name),
})
