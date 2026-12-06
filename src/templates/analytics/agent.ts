import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"
import { DateRange } from "../../dates/DateMath.ts"
import { Dimension } from "./domain/Analytics.ts"

// What a browser agent may do in the analytics app. The page's three fixed tools (snapshot, query,
// act) reach every component listed in `allow`; the task tools below are named shortcuts for the
// questions people ask most. Every action runs through the same `update` a click does.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "analytics_open_screen",
		title: "Open a report",
		description: "Open the overview, funnels, users, events or settings.",
		target: { id: "analytics", action: "RequestedOpenScreen" },
		input: Schema.Struct({ screen: Schema.Literals(["overview", "funnels", "users", "events", "settings"]) }),
	},
	{
		name: "analytics_set_period",
		title: "Set the period",
		description: "Report on a period ({ start, end } ISO dates) and say whether to compare it with the period before.",
		target: { id: "analytics", action: "PickedRange" },
		input: Schema.Struct({ range: DateRange, compare: Schema.Boolean }),
	},
	{
		name: "analytics_filter_segment",
		title: "Filter the segment",
		description: "Turn a segment value on or off: dimension country, device, source or plan, and a value such as Germany, Mobile, Search or Pro.",
		target: { id: "analytics", action: "ToggledSegmentValue" },
		input: Schema.Struct({ dimension: Dimension, value: Schema.String, on: Schema.Boolean }),
	},
]

export const allow = allowList({
	actions: [
		"Analytics.*",
		"OverviewPage.*",
		"UsersPage.*",
		"EventsPage.*",
		"SettingsPage.*",
		"AppShell.*",
		"Members.*",
	],
	tasks: tasks.map((task) => task.name),
})
