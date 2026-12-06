import "@w3c/webmcp-polyfill/auto"
import { BrowserHost, Html } from "effect/ui/html"
import { Effect, Layer, Schema } from "effect"
import { Notes } from "./notes.ts"
import { SaveWorkflow, Workflows } from "./workflows.ts"
import { AgentConfirm, layer as confirmLayer } from "./ui/uicontext/components/agent/AgentConfirm.ts"
import { layer as pageLayer, type TaskTool } from "./ui/uicontext/components/agent/AgentPage.ts"
import "./base.css"

const App = Html.component({ name: "ContractExamples", model: Schema.Null, message: Schema.Never }).make({
	init: () => null,
	update: {},
	view: (h) => h.div.attr("class", "contract-examples").children(
		h.h1.children("Controlled interfaces"),
		Notes(h, {}),
		Workflows(h, {}),
		AgentConfirm(h, {}),
	),
})

const archiveSelection: TaskTool = {
	name: "archive_selection",
	title: "Archive selected workflows",
	description: "Archive exactly the selected workflow rows after a person reviews the selection.",
	target: { id: "workflows", action: "ClickedAction" },
	input: Schema.Struct({ action: Schema.Literal("archive") }),
	targetAcknowledgement: "explicit",
	consequential: true,
}

const root = document.querySelector("main")
if (root === null) throw new Error("Missing example root.")
const main = BrowserHost.mount(App, {}, root).pipe(
	Layer.provide(SaveWorkflow.layer),
	Layer.provide(pageLayer({
		allow: {
			actions: ["DataGrid.CommittedEdit", "DataGrid.RequestedSelection"],
			tasks: [archiveSelection.name],
		},
		tasks: [archiveSelection],
	})),
	Layer.provide(confirmLayer()),
)
Effect.runFork(Layer.launch(main))
