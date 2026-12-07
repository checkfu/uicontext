import type { AppIconName } from "./icons.ts"

// The flagship apps: the landing page's hero tabs, in this order and under these short names, each
// with a line that fits the stage's title bar. Plain data, so the MCP index can read it too.
export const flagshipList: ReadonlyArray<readonly [slug: string, name: string, icon: AppIconName, tagline: string]> = [
	["issue-tracker", "Issue tracker", "tasks", "Issues, cycles and projects, run by keyboard"],
	["team-chat", "Team chat", "chat", "Channels, threads and huddles for the whole company"],
	["doc-workspace", "Company brain", "brain", "A team wiki AI answers from"],
	["automation-builder", "Workflow builder", "flow", "Workflows that connect apps and run on their own"],
	["ai-chat", "Chat", "sparkle", "An assistant that cites and builds beside you"],
	["work", "Work", "work", "Hand an agent an outcome, get back a file"],
	["agent-studio", "Agent studio", "code", "Coding agents at work, each on its own branch"],
	["bot-console", "Bots", "bot", "Bots with a role and a schedule that report back"],
	["design-tool", "Design", "pen", "Screens drawn by people and agents on one canvas"],
	["whiteboard", "Whiteboard", "shapes", "An infinite board to think on together"],
	["saas-dashboard", "SaaS dashboard", "dashboard", "Revenue, customers and billing in one frame"],
]

export const flagshipSlugs: ReadonlyArray<string> = flagshipList.map(([slug]) => slug)
