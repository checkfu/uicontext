import type { TemplateManifest } from "../../../scripts/starters.ts"

export const template = {
	slug: "agent-studio",
	order: 90,
	title: "Agent studio",
	description: "Run several coding agents at once, each on its own branch. Review their changes line by line, and merge once checks pass.",
	dir: "agent-studio",
	entry: "AgentStudio",
	screens: [
		{ path: "/", title: "Home", description: "Start a workspace: repository, branch, task, model and effort, Code or Ask. Below, the workspaces that need a look. With no repository yet, where to connect one." },
		{ path: "/w/:id", title: "Workspace", description: "Chats in tabs, each its own agent in the worktree, with folded tool calls, changed-file cards and turn footers; @ to name a repository file and attached files in the composer; the branch strip with checks, AI review, Create PR and Merge; and the changes, checks (with an editable title and description), terminal, browser and files panes." },
		{ path: "/artifacts", title: "Artifacts", description: "Pages the agents made: open one in a sandboxed frame, publish it as a read-only link at one version, and comment so the agent revises it." },
		{ path: "/routines", title: "Routines", description: "Prompts an agent runs on a cron schedule or when checks fail, a pull request opens or an issue gets a label: each run a workspace, as its maker. Run now, turn off and on, edit, and every run with why one was refused." },
		{ path: "/usage", title: "Usage", description: "Spend against the monthly budget, by model and by workspace." },
		{ path: "/s/webhook-retries-shared", title: "Shared workspace", description: "A workspace shared by link, read-only: the chats and the change, no tool output." },
		{ path: "/settings", title: "Settings", description: "Each repository's setup, run command, environment and spend limits; saved prompts as slash commands; connected apps; shared links." },
	],
	backend: { file: "services/Workspaces.ts", service: "Workspaces", sample: "services/seed.ts" },
	remove: ["services/seed.ts and services/pages.ts, and Workspaces.sample in services/Workspaces.ts, which pretends to be the agents, the worktrees and the code host"],
	preview: { fixtures: ["worst", "empty", "no-repos"] },
} as const satisfies TemplateManifest
