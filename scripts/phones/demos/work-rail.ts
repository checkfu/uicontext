import { WorkRail, type WorkRailCard } from "../../../src/native/WorkRail.ts"
import { noop, screen } from "../demo.ts"

export default screen((h, s) => WorkRail(h, {
	progress: [
		{ id: "p1", label: "Read the data room", status: "done" },
		{ id: "p2", label: "Pull Q4 usage from the sheet", status: "done" },
		{ id: "p3", label: "Add the forecast slide", status: "in-progress" },
		{ id: "p4", label: "Check it against the deck's style", status: "not-started" },
	],
	outputs: [{ id: "deck", name: "Halden-Account-Plan.pptx", detail: "Slides · 9 slides", onOpen: noop }, { id: "sheet", name: "Forecast.xlsx", generating: true, onOpen: noop }],
	context: {
		connectors: [{ id: "files", name: "Files", mark: { letter: "F", tone: "blue" }, access: "Allowed" }, { id: "chat", name: "Team chat", mark: { letter: "T", tone: "purple" }, access: "Asks first" }],
		folder: "Halden / Data room",
		files: [{ id: "f1", name: "Halden-usage-Q4.xlsx" }],
	},
	open: s.get<ReadonlyArray<WorkRailCard>>("rail", ["progress", "outputs"]),
	onToggle: (card, open) => s.to("rail", open ? [...s.get<ReadonlyArray<WorkRailCard>>("rail", ["progress", "outputs"]), card] : s.get<ReadonlyArray<WorkRailCard>>("rail", ["progress", "outputs"]).filter((c) => c !== card)),
}))
