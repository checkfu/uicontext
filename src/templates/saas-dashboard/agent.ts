import { Schema } from "effect"
import type { AllowList, TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in the dashboard. The page's three fixed tools (snapshot, query, act)
// reach every component listed in `allow`; the task tools below are named shortcuts for the things
// people ask for most. Every action runs through the same `update` a click does.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "dashboard_open_screen",
		title: "Open a screen",
		description: "Open the overview, customers, billing, search, notifications, docs or settings in a tab.",
		target: { id: "dashboard", action: "RequestedOpenScreen" },
		input: Schema.Struct({ screen: Schema.Literals(["overview", "customers", "billing", "search", "notifications", "docs", "settings"]) }),
	},
	{
		name: "dashboard_show_account",
		title: "Show an account",
		description: "Show an account's details, activity and notes in the side panel, by id (such as bluefin-analytics).",
		target: { id: "dashboard", action: "SelectedCustomer" },
		input: Schema.Struct({ id: Schema.String }),
	},
]

export const allow: AllowList = {
	actions: [
		"Dashboard.*",
		"OverviewPage.*",
		"CustomersPage.*",
		"CustomerCard.*",
		"BillingPage.*",
		"SearchPage.*",
		"NotificationsPage.*",
		"SettingsPage.*",
		"AppShell.*",
		"TabStrip.*",
		"DataGrid.*",
		"Chart.*",
		"Members.*",
	],
	tasks: tasks.map((task) => task.name),
}
