import { Tabs } from "../../../src/native/Tabs.ts"
import { rows, screen } from "../demo.ts"

export default screen((h, s) => Tabs(h, {
	label: "Views",
	value: s.get("tab", "open"),
	items: [{ value: "open", label: "Open", count: 4 }, { value: "done", label: "Done" }, { value: "later", label: "Later" }],
	onChange: s.set("tab"),
	panel: (tab) => h.view.children(...rows(h, ...(tab === "open" ? ["Crash on save", "Slow search", "Dark mode", "Export drops a row"] : tab === "done" ? ["Login loop", "Flaky upload test"] : ["Offline mode"]))),
}))
