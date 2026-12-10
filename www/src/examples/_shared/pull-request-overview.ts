import type { PullRequestOverviewData } from "../../../../src/PullRequestOverview.ts"

// A pull request on a small team's repository, as Rosa opens it to review
export const pullRequest: PullRequestOverviewData = {
	title: "Cache invoice totals per customer",
	number: 512,
	repository: "fieldwork/api",
	author: "Sam Ortiz",
	head: "sam/invoice-totals-cache",
	base: "main",
	state: "open",
	additions: 214,
	deletions: 37,
	issue: null,
	reviewers: [
		{ name: "Rosa Diaz", state: "requested" },
		{ name: "Lena Park", state: "approved" },
		{ name: "Review agent", kind: "agent", state: "commented" },
	],
	checks: [
		{ name: "Typecheck", status: "passed", required: true },
		{ name: "Lint", status: "passed", required: true },
		{ name: "Unit tests", status: "pending", required: true },
		{ name: "Migrations", status: "passed" },
	],
	sync: { state: "behind", commits: 3 },
}

export const issues = [
	{ key: "FW-431", title: "Invoice totals take seconds on large accounts", state: "open" as const },
	{ key: "FW-418", title: "Customer page loads slowly", state: "open" as const },
]

export const written = { key: "FW-512", title: "Cache invoice totals per customer", state: "open" as const }
