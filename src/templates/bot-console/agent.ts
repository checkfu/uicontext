import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in Bots. The page's three fixed tools (snapshot, query, act) reach
// every component listed in `allow`; the task tools below are named shortcuts for what people ask
// most. Every action runs through the same `update` a click does, and anything with outside impact
// (pausing a bot, creating one, taking over a screen) asks the person first.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "bots_open_bot",
		title: "Open a bot",
		description: "Open a bot's conversation, with its panel on Profile, Memory, Skills, Team, Secrets or Channels. Bots: juno (primary), sol, wren, pip, otto, mae.",
		target: { id: "bot-console", action: "RequestedOpenBot" },
		input: Schema.Struct({ bot: Schema.String, panel: Schema.optional(Schema.Literals(["Profile", "Memory", "Skills", "Team", "Secrets", "Channels"])) }),
	},
	{
		name: "bots_message_primary",
		title: "Message Juno",
		description: "Send Juno, the primary bot, a message. It hands work to the bot whose job it is; name one with @Name to ask it directly. Open Juno's conversation first.",
		target: { id: "bot-console-bot:juno", action: "RequestedSend" },
		input: Schema.Struct({ text: Schema.String }),
	},
	{
		name: "bots_draft_bot",
		title: "Draft a bot",
		description: "Draft a new bot from one sentence: what it does, when, and where it reports. The person checks the draft before it's made. Open the new-bot page first.",
		target: { id: "bot-console-new-bot", action: "RequestedDraft" },
		input: Schema.Struct({ sentence: Schema.String }),
	},
	{
		name: "bots_run_routine",
		title: "Run a routine now",
		description: "Run a routine by its id, from the routines page. Open it first.",
		target: { id: "bot-console-schedule", action: "ClickedRunNow" },
		input: Schema.Struct({ routine: Schema.String }),
	},
]

export const allow = allowList({
	actions: [
		"Bots.*",
		"BotPage.*",
		"GroupPage.*",
		"NewBotPage.*",
		"SchedulePage.*",
		"RoutineEditor.*",
		"Approval.*",
		"Composer.*",
		"ComputerView.*",
		"SkillLibrary.*",
		"MemoryViewer.*",
		"ConnectorCard.*",
	],
	tasks: tasks.map((task) => task.name),
})
