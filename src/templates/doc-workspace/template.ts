import type { TemplateManifest } from "../../../scripts/starters.ts"

export const template = {
	slug: "doc-workspace",
	order: 30,
	title: "Company brain",
	description: "A team’s pages, databases and wiki in one place. AI answers questions from it and links to its sources.",
	dir: "doc-workspace",
	entry: "DocWorkspace",
	screens: [
		{ path: "/", title: "Wiki", description: "The company wiki: link lists, then every wiki page with its owner and verification." },
		{ path: "/pages/:id", title: "Page", description: "Blocks with handles, `/` and `@`, databases, comments on a phrase, verification, history, analytics, Publish to web, a table of contents and backlinks. `?block=` opens it at a block. A page you can't open asks for access." },
		{ path: "/ask", title: "Ask", description: "Questions answered from the workspace, each part citing the page and block it came from, with follow-ups." },
		{ path: "/inbox", title: "Inbox", description: "Requests for access to let in or decline, your pages whose verification runs out, and mentions of you." },
		{ path: "/teamspaces", title: "Teamspaces", description: "Every teamspace you may find: yours, open ones to join, closed ones to ask to join." },
		{ path: "/teamspaces/:id", title: "Teamspace", description: "Who can find the teamspace, what members may do with its pages, and its members." },
		{ path: "/trash", title: "Trash", description: "Trashed pages with their subpages, to restore or delete for good." },
		{ path: "/import", title: "Import", description: "A Markdown file made a page, or a CSV a database of its rows." },
		{ path: "/public/:link", title: "Public page", description: "A page published to the web, read-only for anyone with the link: its body, databases and the pages under it." },
		{ path: "/today", title: "Today", description: "Today’s note, made the first time you open it." },
	],
	backend: { file: "services/Docs.ts", service: "Docs", sample: "services/seed.ts" },
	remove: [
		"services/seed.ts, services/seedPages.ts, and Docs.sample in services/Docs.ts",
		"Ask, if you have no model: components/AskPanel.ts, the Ask route, and the Ask row in components/SearchModal.ts",
		"The trash, if pages delete at once: pages/trash/TrashPage.ts and the Trash route",
	],
	preview: { fixtures: ["worst"] },
} as const satisfies TemplateManifest
