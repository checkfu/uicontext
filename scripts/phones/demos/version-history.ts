import { VersionHistory } from "../../../src/native/canvas/VersionHistory.ts"
import { noop, padded } from "../demo.ts"

// a tap shows a version; the run of autosaves between named ones opens on a tap
export default padded((h, s) => VersionHistory(h, {
	now: "2026-12-08T16:00:00Z",
	timeZone: "UTC",
	current: s.get<string | null>("version", null),
	open: s.get<ReadonlyArray<string>>("open", []),
	onCurrentChange: s.set("version"),
	onToggleRun: (first) => {
		const open = s.get<ReadonlyArray<string>>("open", [])
		return s.to("open", open.includes(first) ? open.filter((id) => id !== first) : [...open, first])
	},
	onRestore: () => noop,
	versions: [
		{ id: "v6", name: null, author: "Ana Lima", at: "2026-12-08T15:52:00Z" },
		{ id: "v5", name: "Checkout, final", note: "Card form and the success screen", author: "Ana Lima", at: "2026-12-08T14:10:00Z" },
		{ id: "v4", name: null, author: "Bo Chen", at: "2026-12-08T11:30:00Z" },
		{ id: "v3", name: null, author: "Ana Lima", at: "2026-12-08T10:05:00Z" },
		{ id: "v2", name: "Review with Bo", author: "Ana Lima", at: "2026-12-07T17:40:00Z" },
		{ id: "v1", name: "First draft", author: "Ana Lima", at: "2026-12-05T09:00:00Z" },
	],
}))
