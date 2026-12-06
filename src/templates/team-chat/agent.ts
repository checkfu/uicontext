import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in the team chat. The page's fixed tools (snapshot, query, act) reach
// every component listed in `allow`; the task tools are named shortcuts for what people do most.
// Posting and deleting are consequential: a person confirms.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "team_chat_open_conversation",
		title: "Open a conversation",
		description: "Open a channel or DM by its id: general, design-crit, eng-platform, launch-q3, incidents, dm-ben…",
		target: { id: "team-chat", action: "RequestedOpenConversation" },
		input: Schema.Struct({ id: Schema.String }),
	},
	{
		name: "team_chat_post",
		title: "Post in the open conversation",
		description: "Post a message in the open conversation as the person.",
		target: { id: "team-chat-conversation", action: "RequestedPost" },
		input: Schema.Struct({ text: Schema.String }),
	},
	{
		name: "team_chat_summarize",
		title: "Summarize a conversation",
		description: "Summarize a conversation in the side panel, by its id; parent names a thread in it, or null.",
		target: { id: "team-chat", action: "RequestedRecapConversation" },
		input: Schema.Struct({ conversation: Schema.String, parent: Schema.NullOr(Schema.String) }),
	},
]

export const allow = allowList({
	actions: [
		"TeamChat.*",
		"ConversationPage.*",
		"ChannelSidebar.*",
		"ChannelHeader.*",
		"Channel.*",
		"Composer.*",
		"ActivityInbox.*",
		"Search.*",
		"StatusPicker.*",
		"Call.*",
		"CommandMenu.*",
		"ScheduledPage.*",
		"ChannelCanvas.*",
		"ChannelList.*",
	],
	tasks: tasks.map((task) => task.name),
})
