import { Schema } from "effect"
import type { AllowList, TaskTool } from "../../agent/AgentPage.ts"
import { NewDeal, Stage } from "./domain/Crm.ts"

// What a browser agent may do in the CRM. The page's three fixed tools (snapshot, query, act) reach
// every component listed in `allow`; the task tools below are named shortcuts for the things people
// ask an agent most. Every action runs through the same `update` a click does.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "crm_open_record",
		title: "Open a deal, company or person",
		description: "Open a record's page by its kind (deal, company or person) and id, such as deal d12.",
		target: { id: "crm", action: "RequestedOpenRecord" },
		input: Schema.Struct({ kind: Schema.Literals(["deal", "company", "person"]), id: Schema.String }),
	},
	{
		name: "crm_open_screen",
		title: "Open a screen",
		description: "Open the pipeline, deals, companies, people, inbox, tasks, reports or import screen.",
		target: { id: "crm", action: "RequestedOpenScreen" },
		input: Schema.Struct({ screen: Schema.Literals(["pipeline", "deals", "companies", "people", "inbox", "tasks", "reports", "import"]) }),
	},
	{
		name: "crm_move_deal",
		title: "Move a deal to a stage",
		description: "On the pipeline, move a deal by id to lead, qualified, proposal, negotiation, won or lost. A deal needs an amount to be won.",
		target: { id: "crm-pipeline", action: "RequestedMoveDeal" },
		input: Schema.Struct({ deal: Schema.String, stage: Stage }),
	},
	{
		name: "crm_create_deal",
		title: "Create a deal",
		description: "On the pipeline, add a deal: a name, a company ({ _tag: Existing, id } or { _tag: New, name }), a stage, an amount or null, an ISO close date and an owner (jordan, priya, marcus, sofia or kenji).",
		target: { id: "crm-pipeline", action: "SubmittedNewDeal" },
		input: Schema.Struct({ deal: NewDeal }),
	},
]

export const allow: AllowList = {
	actions: [
		"Crm.*",
		"PipelinePage.*",
		"DealsPage.*",
		"DealPage.*",
		"InboxPage.*",
		"TasksPage.*",
		"ReportsPage.*",
		"ImportPage.*",
		"AppShell.*",
		"Board.*",
		"DataGrid.*",
		"ViewToolbar.*",
		"Detail.*",
	],
	tasks: tasks.map((task) => task.name),
}
