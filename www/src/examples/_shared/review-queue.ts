import type { QueueItem } from "../../../../src/ReviewQueue.ts"

// A small team's pull requests, seen by Rosa
export const now = "2026-12-10T10:00:00Z"
export const items: ReadonlyArray<QueueItem> = [
	{ id: "512", title: "Cache invoice totals per customer", repository: "fieldwork/api", number: 512, author: "Sam Ortiz", state: "open", requested: ["Rosa"], checks: "failed", updated: "2026-12-10T09:12:00Z", unread: true },
	{ id: "509", title: "Move the billing page to the new table", repository: "fieldwork/web", number: 509, author: "Agent", state: "open", requested: ["Rosa"], checks: "pending", updated: "2026-12-10T07:40:00Z" },
	{ id: "503", title: "Drop the unused export queue", repository: "fieldwork/api", number: 503, author: "Lena Park", state: "open", requested: ["Rosa"], review: "changes", checks: "passed", updated: "2026-12-08T16:20:00Z" },
	{ id: "498", title: "Retry webhook deliveries with backoff", repository: "fieldwork/api", number: 498, author: "Rosa", state: "open", requested: ["Sam Ortiz"], review: "approved", checks: "passed", updated: "2026-12-09T13:05:00Z" },
	{ id: "495", title: "Show tax lines on receipts", repository: "fieldwork/web", number: 495, author: "Rosa", state: "open", requested: ["Lena Park"], checks: "pending", updated: "2026-12-10T08:30:00Z" },
	{ id: "490", title: "Try a denser invoice list", repository: "fieldwork/web", number: 490, author: "Rosa", state: "draft", requested: [], updated: "2026-12-06T11:00:00Z" },
	{ id: "481", title: "Paginate the audit log", repository: "fieldwork/api", number: 481, author: "Rosa", state: "merged", requested: [], checks: "passed", updated: "2026-12-04T15:00:00Z" },
]
