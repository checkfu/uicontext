import type { TemplateManifest } from "../../../scripts/starters.ts"

export const template = {
	slug: "issue-tracker",
	order: 20,
	title: "Issue tracker",
	description: "Track a product team’s work from the keyboard. Triage new issues, plan cycles, and see it all as a list, board or timeline.",
	dir: "issue-tracker",
	entry: "IssueTracker",
	screens: [
		{ path: "/", title: "Issues", description: "The first saved view, grouped by status. j/k to move, s/a/l to change, c to create, ⌘K for everything, ? for every key." },
		{ path: "/views/:view", title: "Saved view", description: "Any saved view as a list, board or timeline, with its filter and Display options: grouping, sub-grouping, ordering and properties." },
		{ path: "/my-issues", title: "My issues", description: "Issues assigned to you, created by you, and ones you subscribe to." },
		{ path: "/teams/:team", title: "Team", description: "One team's issues, in any saved view." },
		{ path: "/issues/:id", title: "Issue", description: "One issue: properties and relations edited in place, sub-issues, the description, an agent to hand it to, activity and comments." },
		{ path: "/inbox", title: "Inbox", description: "Notifications on your issues: mark read, clear, snooze." },
		{ path: "/triage", title: "Triage", description: "Incoming issues to accept (1), merge as a duplicate (2) or decline (3)." },
		{ path: "/cycles", title: "Cycles", description: "The current and upcoming cycles, with capacity and the current burn-up." },
		{ path: "/cycles/:id", title: "Cycle", description: "A cycle's issues beside its progress, and a way to move unfinished work to the next." },
		{ path: "/projects", title: "Projects", description: "Every project's health, lead, target and progress, as a list or a timeline." },
		{ path: "/loops", title: "Loops", description: "Agents that work on their own: on a schedule, or when an issue starts to match; runs with a retry." },
		{ path: "/roadmap", title: "Roadmap", description: "Every project as a bar from start to target, by initiative, status or lead; drag to reschedule, and see what a late blocker pushes." },
		{ path: "/initiatives", title: "Initiatives", description: "Goals above projects: each one's health from its projects, its owner, target and progress." },
		{ path: "/initiatives/:id", title: "Initiative", description: "The projects toward one goal, with their health, progress and latest updates." },
		{ path: "/projects/:id", title: "Project", description: "Milestones, the latest health update and a composer for the next, and the project's issues." },
	],
	backend: { file: "services/Issues.ts", service: "Issues", sample: "services/seed.ts" },
	remove: [
		"services/seed.ts, and Issues.sample in services/Issues.ts",
		"The saved views you don’t want in services/seed.ts",
		"A screen you don’t need: its page in pages/, its route in routes.ts and its link in App.ts",
	],
} as const satisfies TemplateManifest
