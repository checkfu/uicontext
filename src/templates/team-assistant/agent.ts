import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in the team assistant. The page's fixed tools (snapshot, query, act)
// reach every component listed in `allow`; the task tools are named shortcuts. Answering Scout's
// approvals and changing its settings are consequential: a person confirms.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "team_assistant_open_channel",
		title: "Open a channel",
		description: "Open a channel by its id: triage, payments or general.",
		target: { id: "team-assistant", action: "RequestedOpenChannel" },
		input: Schema.Struct({ channel: Schema.String }),
	},
	{
		name: "team_assistant_post",
		title: "Post in the open channel",
		description: "Post a message in the open channel as the person. Start it with @Scout to ask the team's agent.",
		target: { id: "team-assistant-channel", action: "RequestedPost" },
		input: Schema.Struct({ text: Schema.String }),
	},
	{
		name: "team_assistant_open_settings",
		title: "Open the agent's settings",
		description: "Open the settings of the team's agent.",
		target: { id: "team-assistant", action: "RequestedOpenSettings" },
		input: Schema.Struct({}),
	},
]

export const allow = allowList({
	actions: [
		"TeamAssistant.*",
		"ChannelPage.*",
		"AssistantSettings.*",
		"AppShell.*",
		"Channel.*",
		"Composer.*",
		"Approval.*",
	],
	tasks: tasks.map((task) => task.name),
})
