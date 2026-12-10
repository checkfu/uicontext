import type { Arrangeable } from "../../../../src/WorkspaceList.core.ts"

// Two repositories' workspaces, one in each state, for the Workspace List's examples and its phone demo.

export const sampleNow = "2026-12-10T12:00:00Z"

export const sampleWorkspaces: ReadonlyArray<Arrangeable> = [
	{ id: "dark-mode", repo: "web", repoName: "fieldwork/web", title: "Dark mode for settings", branch: "maya/settings-dark-mode", href: "#workspace-dark-mode", status: "running", activity: "Editing SettingsPage.tsx", additions: 36, deletions: 6, age: "now", activeAt: "2026-12-10T12:00:00Z", createdAt: "2026-12-10T10:30:00Z" },
	{ id: "invoices", repo: "web", repoName: "fieldwork/web", title: "Paginate the invoices table", branch: "maya/invoices-paging", href: "#workspace-invoices", status: "failed", activity: "Unit tests failed", additions: 28, deletions: 1, age: "51m", activeAt: "2026-12-10T11:09:00Z", createdAt: "2026-12-09T15:00:00Z" },
	{ id: "onboarding", repo: "web", repoName: "fieldwork/web", title: "Shorter onboarding copy", branch: "maya/onboarding-copy", href: "#workspace-onboarding", status: "setup", age: "now", activeAt: "2026-12-10T11:59:00Z", createdAt: "2026-12-10T11:59:00Z" },
	{ id: "date-picker", repo: "web", repoName: "fieldwork/web", title: "Fix the date picker’s time zone", branch: "maya/date-picker-zone", href: "#workspace-date-picker", status: "merged", activity: "Merged #505", additions: 3, deletions: 1, age: "21h", activeAt: "2026-12-09T15:00:00Z", createdAt: "2026-12-08T09:00:00Z" },
	{ id: "audit", repo: "api", repoName: "fieldwork/api", title: "Export the audit log as CSV", branch: "maya/audit-export", href: "#workspace-audit", status: "waiting", activity: "Run a database migration?", unread: true, additions: 17, deletions: 0, age: "14m", activeAt: "2026-12-10T11:46:00Z", createdAt: "2026-12-10T09:00:00Z" },
	{ id: "webhooks", repo: "api", repoName: "fieldwork/api", title: "Retry webhook deliveries", branch: "maya/webhook-retries", href: "#workspace-webhooks", status: "ready", activity: "Ready to merge #509", additions: 26, deletions: 2, age: "1h", activeAt: "2026-12-10T11:00:00Z", createdAt: "2026-12-09T13:00:00Z" },
	{ id: "config", repo: "api", repoName: "fieldwork/api", title: "Move settings into config", branch: "maya/config", href: "#workspace-config", status: "conflicts", activity: "Conflicts with main", additions: 41, deletions: 19, age: "3h", activeAt: "2026-12-10T09:00:00Z", createdAt: "2026-12-08T16:00:00Z" },
	{ id: "search-index", repo: "api", repoName: "fieldwork/api", title: "Rebuild the search index nightly", branch: "maya/search-nightly", href: "#workspace-search-index", status: "checks", additions: 12, deletions: 4, age: "2m", activeAt: "2026-12-10T11:58:00Z", createdAt: "2026-12-10T08:00:00Z" },
	{ id: "reminders", repo: "api", repoName: "fieldwork/api", title: "Why do reminders send twice?", branch: "maya/reminders-question", href: "#workspace-reminders", status: "idle", unread: true, owner: "Sam Ortiz", age: "38m", activeAt: "2026-12-10T11:22:00Z", createdAt: "2026-12-10T11:00:00Z" },
]
