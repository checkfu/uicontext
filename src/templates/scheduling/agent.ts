import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in the scheduling app. The page's three fixed tools (snapshot, query,
// act) reach every component listed in `allow`; the task tools below are named shortcuts for what
// people ask an agent most. Every action runs through the same `update` a click does.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "scheduling_open_screen",
		title: "Open a screen",
		description: "Open the calendar, find-a-time, bookings, booking (the booking pages) or availability screen.",
		target: { id: "scheduling", action: "RequestedOpenScreen" },
		input: Schema.Struct({ screen: Schema.Literals(["calendar", "find-a-time", "booking", "availability", "bookings"]) }),
	},
	{
		name: "scheduling_show_day",
		title: "Show a day on the calendar",
		description: 'On the calendar, show the week (or day) around a date, "YYYY-MM-DD".',
		target: { id: "scheduling-calendar", action: "ChoseDate" },
		input: Schema.Struct({ date: Schema.String }),
	},
	{
		name: "scheduling_move_event",
		title: "Move an event",
		description: "On the calendar, give an event new times by its occurrence id and two ISO instants. A repeating event moves that day only.",
		target: { id: "scheduling-grid", action: "RequestedMoveEvent" },
		input: Schema.Struct({ occurrence: Schema.String, start: Schema.String, end: Schema.String }),
	},
	{
		name: "scheduling_new_event",
		title: "Start a new event",
		description: "On the calendar, open a new event over two ISO instants; the editor asks for its title.",
		target: { id: "scheduling-grid", action: "RequestedCreateEvent" },
		input: Schema.Struct({ start: Schema.String, end: Schema.String }),
	},
	{
		name: "scheduling_find_time_with",
		title: "Add someone to find a time",
		description: "On find-a-time, add or remove a person by id (esther, priya, sofia, kenji or diego).",
		target: { id: "scheduling-find-time", action: "ToggledPerson" },
		input: Schema.Struct({ person: Schema.String, checked: Schema.Boolean }),
	},
]

export const allow = allowList({
	actions: [
		"Scheduling.*",
		"CalendarPage.*",
		"FindTimePage.*",
		"EventTypesPage.*",
		"AvailabilityPage.*",
		"BookPage.*",
		"TimeGrid.*",
		"Calendar.*",
		"AppShell.*",
	],
	tasks: tasks.map((task) => task.name),
})
