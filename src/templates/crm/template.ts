import type { TemplateManifest } from "../../../scripts/starters.ts"

export const template = {
	slug: "crm",
	order: 60,
	title: "CRM",
	description: "Work a sales pipeline. Move deals through stages toward a weighted forecast, and see every touch on a timeline.",
	dir: "crm",
	entry: "CrmTemplate",
	screens: [
		{ path: "/", title: "Pipeline", description: "Open deals by stage with each stage’s total, the weighted forecast, drag to move, Undo, and quick add." },
		{ path: "/deals", title: "Deals", description: "Every deal in a grid, on saved views, narrowed by filters and a close-date range, exported as CSV." },
		{ path: "/deals/:id", title: "Deal", description: "The stage path, fields edited in place, the next step, people, tasks, and the timeline of emails, calls, meetings and notes." },
		{ path: "/companies/:id", title: "Company", description: "What enrichment found, its deals and people, and its history." },
		{ path: "/people/:id", title: "Person", description: "Their company, the deals they’re on, their tasks and every touch." },
		{ path: "/inbox", title: "Inbox", description: "Logged emails beside the one being read, linked to the person, company and deal." },
		{ path: "/tasks", title: "Tasks", description: "Overdue, today and the week ahead, ticked off in place." },
		{ path: "/reports", title: "Reports", description: "Won and lost by month, pipeline by stage, win rate and days to win, by period." },
		{ path: "/import", title: "Import", description: "Contacts from a CSV: match columns, review the rows that can’t come in, import the rest." },
	],
	backend: { file: "services/Crm.ts", service: "Crm", sample: "services/seed.ts" },
	remove: ["services/seed.ts, and Crm.sample in services/Crm.ts", "The sample CSV in domain/Import.ts"],
	preview: { fixtures: ["worst", "empty"] },
} as const satisfies TemplateManifest
