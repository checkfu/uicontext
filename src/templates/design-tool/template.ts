import type { TemplateManifest } from "../../../scripts/starters.ts"
import type { DesignRoute } from "./routes.ts"

export const template = {
	slug: "design-tool",
	order: 140,
	title: "Design",
	description: "Design screens with people and agents on one infinite canvas. Ask an agent for a screen, watch it draw, then prototype and hand off. On a phone the file opens to view: pan, zoom, inspect a layer and comment.",
	dir: "design-tool",
	entry: "DesignTool",
	screens: [
		{ path: "/", title: "File", description: "The file on its first page: pages and layers, the canvas with its tools, and the properties panel." },
		{ path: "/pages/:page", title: "Page", description: "Any page of the file, in design, prototype or inspect mode, with comments and version history beside it." },
	],
	// the preview opens on the screens, not the title card
	preview: { props: { route: { _tag: "Page", params: { page: "flows" }, search: {} } satisfies DesignRoute } },
	backend: { file: "services/Design.ts", service: "Design", sample: "services/seed.ts" },
	remove: ["services/seed.ts, and Design.sample in services/Design.ts", "The collaborators' moving cursors: peerCursor in pages/FilePage.ts, once presence comes from your server", "The sample design agent: DesignAgent.sample in services/DesignAgent.ts, once your model draws through it"],
} as const satisfies TemplateManifest
