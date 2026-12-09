import type { TemplateManifest } from "../../../scripts/starters.ts"
import type { DesignRoute } from "./routes.ts"

export const template = {
	slug: "design-tool",
	order: 140,
	title: "Design",
	description: "Design screens with people and agents on one infinite canvas, in a team's files and folders. Ask an agent for a screen, watch it draw, then prototype and hand off. On a phone, draw, edit and comment, and ask the agent too.",
	dir: "design-tool",
	entry: "DesignTool",
	screens: [
		{ path: "/", title: "Files", description: "The team's files, each drawn from its first page: search, folders, a trash, and a menu on each file." },
		{ path: "/files/:file", title: "File", description: "A file on its first page: pages and layers, the canvas with its tools, and the properties panel." },
		{ path: "/files/:file/pages/:page", title: "Page", description: "Any page of a file, in design, prototype or inspect mode, with comments and version history beside it." },
		{ path: "/settings/:tab", title: "Settings", description: "The team's members and look, the apps and AI clients its agents use, what those clients did, and the agent's monthly spend." },
	],
	// the preview opens on the screens, not the title card
	preview: { props: { route: { _tag: "Page", params: { file: "habit-app", page: "flows" }, search: {} } satisfies DesignRoute } },
	backend: { file: "services/Design.ts", service: "Design", sample: "services/seed.ts" },
	remove: ["services/seed.ts and services/seedSettings.ts, and Design.sample in services/Design.ts", "The collaborators' moving cursors: peerCursor in pages/FilePage.ts, once presence comes from your server", "The sample design agent: DesignAgent.sample in services/DesignAgent.ts, once your model draws through it"],
} as const satisfies TemplateManifest
