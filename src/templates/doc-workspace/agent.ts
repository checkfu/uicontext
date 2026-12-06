import { Schema } from "effect"
import type { AllowList, TaskTool } from "../../agent/AgentPage.ts"
import { PageSection } from "../../PageTree.ts"

// What a browser agent may do in the company brain. The page's three fixed tools (snapshot, query,
// act) reach every component listed in `allow`; the task tools below are named shortcuts for the
// things people ask an agent most. Every action runs through the same `update` a click does, and
// moving a page to the trash asks a person first.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "doc_workspace_open_page",
		title: "Open a page",
		description: "Open a page by its id, such as p-pto or p-roadmap. page_snapshot lists the pages in the tree.",
		target: { id: "doc-workspace", action: "RequestedOpenPage" },
		input: Schema.Struct({ id: Schema.String }),
	},
	{
		name: "doc_workspace_create_page",
		title: "Create a page",
		description: "Create an empty page inside a parent page (its id), or at the top of the workspace or private section when parent is null. The new page opens.",
		target: { id: "doc-workspace-sidebar", action: "RequestedCreatePage" },
		input: Schema.Struct({ parent: Schema.NullOr(Schema.String), section: PageSection }),
	},
	{
		name: "doc_workspace_rename_page",
		title: "Rename a page",
		description: "Give a page a new title, by its id.",
		target: { id: "doc-workspace-sidebar", action: "RequestedRenamePage" },
		input: Schema.Struct({ page: Schema.String, title: Schema.String }),
	},
	{
		name: "doc_workspace_ask",
		title: "Ask the workspace",
		description: "Ask a question; the Ask panel answers from the workspace's pages and cites the blocks it used. Read the answer with page_snapshot.",
		target: { id: "doc-workspace", action: "RequestedAskQuestion" },
		input: Schema.Struct({ question: Schema.String }),
	},
	{
		name: "doc_workspace_trash_page",
		title: "Move a page to the trash",
		description: "Move a page and its subpages to the trash, by its id. A person confirms; it can be restored from the trash.",
		target: { id: "doc-workspace-sidebar", action: "RequestedTrashPage" },
		input: Schema.Struct({ page: Schema.String }),
		consequential: true,
	},
]

export const allow: AllowList = {
	actions: [
		"DocWorkspace.*",
		"DocPages.*",
		"DocPage.*",
		"DocTrash.*",
		"AskPanel.*",
		"SearchModal.*",
		"VerifiedBadge.*",
		"PageHistory.*",
		"TeamspacePage.*",
		"Members.*",
		"AppShell.*",
		"PageTree.*",
		"Editor.*",
		"Comments.*",
		"Share.*",
		"DataGrid.*",
	],
	tasks: tasks.map((task) => task.name),
}
