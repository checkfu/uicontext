import { BackgroundTasks } from "../../../src/native/BackgroundTasks.ts"
import { padded } from "../demo.ts"

export default padded((h) => BackgroundTasks(h, {
	props: {
		id: "dark-mode",
		now: "2026-12-07T09:14:00.000Z",
		layout: "pane",
		can: ["stop"],
		tasks: [
			{ id: "dev", kind: "command", title: "bun run dev --port 5173", state: "running", startedAt: "2026-12-07T09:02:00.000Z", endedAt: null, output: "VITE v7.1  ready in 412 ms\n➜  Local:   http://localhost:5173/\n12:14:02 [vite] hmr update /src/settings/SettingsPage.tsx" },
			{
				id: "colors", kind: "subagent", title: "Find every hard-coded color under src/settings", state: "finished", startedAt: "2026-12-07T09:03:00.000Z", endedAt: "2026-12-07T09:03:42.000Z",
				output: "Three files set colors by hand: SettingsPage.tsx (4), Toggle.tsx (2), ThemeMenu.tsx (1). Everything else reads the tokens.",
				calls: [
					{ id: "s1", kind: "search", target: "#[0-9a-f]{3,6}", status: "succeeded", duration: 900 },
					{ id: "r1", kind: "read", target: "src/settings/SettingsPage.tsx", status: "succeeded", duration: 300 },
					{ id: "r2", kind: "read", target: "src/settings/Toggle.tsx", status: "succeeded", duration: 200 },
				],
			},
		],
	},
}))
