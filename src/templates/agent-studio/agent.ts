import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in the agent studio. The page's fixed tools (snapshot, query, act)
// reach every component listed in `allow`; the task tools below are named shortcuts. Answering an
// approval and merging are consequential: a person confirms them in the app's dialog.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "agent_studio_start_workspace",
		title: "Start a workspace",
		description: "Start a workspace with an agent on a task, on a new branch. Repositories: fieldwork/web, fieldwork/api.",
		target: { id: "agent-studio", action: "RequestedStartWorkspace" },
		input: Schema.Struct({ repo: Schema.String, task: Schema.String }),
	},
	{
		name: "agent_studio_open_workspace",
		title: "Open a workspace",
		description: "Open a workspace by its id, such as dark-mode, audit-export or invoices-paging.",
		target: { id: "agent-studio", action: "RequestedOpenWorkspace" },
		input: Schema.Struct({ id: Schema.String }),
	},
	{
		name: "agent_studio_answer_approval",
		title: "Answer a workspace's approval",
		description: "Approve or deny the command a workspace's agent is waiting to run. A person confirms.",
		target: { id: "agent-studio", action: "RequestedAnswerGate" },
		input: Schema.Struct({ workspace: Schema.String, approve: Schema.Boolean }),
		consequential: true,
	},
]

export const allow = allowList({
	actions: [
		"AgentStudio.*",
		"WorkspacePage.*",
		"NewWorkspace.*",
		"WorkspaceList.*",
		"ToolCallGroup.*",
		"ChangeSummary.*",
		"DiffReview.*",
		"ChangedFiles.*",
		"Diff.*",
		"Checks.*",
		"Approval.*",
		"Composer.*",
		"FileTree.*",
		"FileEditor.*",
	],
	tasks: tasks.map((task) => task.name),
})
