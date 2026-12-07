import type { TemplateManifest } from "../../../scripts/starters.ts"

export const template = {
	slug: "bot-console",
	order: 130,
	title: "Bots",
	description: "Make a bot from a sentence and message it like a coworker. Each has a role and a schedule, and reports back with charts.",
	dir: "bot-console",
	entry: "BotsTemplate",
	screens: [
		{ path: "/", title: "Today", description: "What needs your OK, reports to read, and what runs next." },
		{ path: "/bots", title: "All bots", description: "Every bot as a card: face, role, status, last report and next run." },
		{ path: "/bots/:bot", title: "Bot", description: "A conversation with one bot beside its profile: what it does, schedule, tools, memory and recent runs." },
		{ path: "/bots/:bot/reports/:report", title: "Report", description: "A report with figures, a chart, sections and links, to follow up on." },
		{ path: "/bots/:bot/routines/:routine", title: "Routine", description: "Edit what a routine does and when, run it now and read its runs." },
		{ path: "/bots/:bot/memory", title: "Memory", description: "What the bot remembers, to correct, forget or approve." },
		{ path: "/bots/:bot/skills", title: "Skills", description: "What the bot knows how to do." },
		{ path: "/bots/:bot/team", title: "Team", description: "Who has a seat on the bot, their roles, and whether the company can find it." },
		{ path: "/groups/:group", title: "Group", description: "Several bots and you in one conversation. Mention a bot to bring it in." },
		{ path: "/routines", title: "Routines", description: "Today's runs on a timeline, and every routine with its history and Run now." },
		{ path: "/new", title: "New bot", description: "Describe a bot in a sentence, then check its name, role, schedule and tools." },
		{ path: "/new/group", title: "New group", description: "Pick the bots for a group conversation." },
		{ path: "/connections", title: "Connections", description: "The apps your bots work in." },
		{ path: "/pages", title: "Pages", description: "Pages bots build and keep up to date, private until shared by link." },
		{ path: "/pages/:page", title: "Page", description: "One kept page to read, share by link or remove." },
	],
	backend: { file: "services/Bots.ts", service: "Bots", sample: "services/seed.ts" },
	remove: ["services/seed.ts, and Bots.sample in services/Bots.ts", "domain/screen.ts, which draws the sample screen (real frames arrive as image URLs)"],
} as const satisfies TemplateManifest
