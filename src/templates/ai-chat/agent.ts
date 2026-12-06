import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in the chat app. The page's fixed tools (snapshot, query, act) reach
// every component listed in `allow`; the task tools are named shortcuts. Deleting a chat is
// consequential: an agent names the chat, and a person confirms.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "ai_chat_open",
		title: "Open a chat",
		description: "Open a chat by its id (see the conversation list), or a new chat without one.",
		target: { id: "ai-chat", action: "RequestedOpen" },
		input: Schema.Struct({ chat: Schema.optional(Schema.String) }),
	},
	{
		name: "ai_chat_send",
		title: "Send a message",
		description: "Send a message in the open chat as the person, and get an answer.",
		target: { id: "ai-chat-page", action: "RequestedSend" },
		input: Schema.Struct({ text: Schema.String }),
	},
]

export const allow = allowList({
	actions: [
		"AiChat.*",
		"ChatPage.*",
		"ConversationList.*",
		"ModelPicker.*",
		"Conversation.*",
		"Composer.*",
		"EffortPicker.*",
		"ArtifactPanel.*",
		"ProjectKnowledge.*",
		"AppShell.*",
	],
	tasks: tasks.map((task) => task.name),
})
