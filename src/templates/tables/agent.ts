import { Schema } from "effect"
import type { AllowList, TaskTool } from "../../agent/AgentPage.ts"
import { TableName } from "./domain/Base.ts"

// What a browser agent may do in the database. The page's three fixed tools (snapshot, query, act)
// reach every component listed in `allow`; the task tools below are named shortcuts for the things
// people ask an agent most. Every action runs through the same `update` a click does.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "tables_open_table",
		title: "Open a table",
		description: "Open a table of the base: Companies or Contacts.",
		target: { id: "tables", action: "RequestedOpenTable" },
		input: Schema.Struct({ table: TableName }),
	},
	{
		name: "tables_open_view",
		title: "Show a saved view",
		description: "Show a saved view of a table. Companies has companies, pipeline, renewals, big and intake; Contacts has contacts, engaged and by-owner.",
		target: { id: "tables", action: "RequestedOpenView" },
		input: Schema.Struct({ table: TableName, view: Schema.String }),
	},
	{
		name: "tables_open_record",
		title: "Open a record",
		description: "Open one record's page by its table and id, such as Companies c1.",
		target: { id: "tables", action: "RequestedOpenRecord" },
		input: Schema.Struct({ table: TableName, id: Schema.String }),
	},
	{
		name: "tables_ask_assistant",
		title: "Ask the base's assistant",
		description: "Send a message to the assistant beside the tables.",
		target: { id: "tables", action: "SentAssistant" },
		input: Schema.Struct({ text: Schema.String }),
	},
]

export const allow: AllowList = {
	actions: [
		"Tables.*",
		"TablePage.*",
		"AppShell.*",
		"DataGrid.*",
		"Board.*",
		"RecordList.*",
		"Calendar.*",
		"FormView.*",
		"ViewToolbar.*",
		"FieldEditor.*",
		"Detail.*",
		"AssistantPanel.*",
	],
	tasks: tasks.map((task) => task.name),
}
