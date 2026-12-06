import "@w3c/webmcp-polyfill/auto"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { Effect, Layer, Schema } from "effect"
import { AgentConfirm, layer as confirmLayer } from "./ui/uicontext/components/agent/AgentConfirm.ts"
import { layer as pageLayer } from "./ui/uicontext/components/agent/AgentPage.ts"
import { DataGrid } from "./ui/uicontext/components/DataGrid.ts"
import "./base.css"

const Message = UiSchema.TaggedEnum({ Archived: { items: Schema.Array(Schema.String) } })
const App = Html.component({
	name: "RegistryAgentTable",
	model: Schema.Struct({ archived: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ archived: [] }),
	update: { Archived: ($, { items }) => $.evolve({ archived: (all) => [...all, ...items] }) },
	view: (h, { archived }) => h.div.children(
		DataGrid(h, {
			props: {
				agentId: "consumer-table",
				label: "Workflows",
				fields: [],
				records: archived.includes("row") ? [] : [{ id: "row", title: "Daily digest", values: {} }],
				actions: [{ id: "archive", label: "Archive selected", consequential: true }],
			},
			onEmit: {
				RequestedAction: ({ action, items }) => action === "archive" ? Message.Archived({ items }) : undefined,
				RequestedEdit: () => undefined,
				RequestedOpen: () => undefined,
				RequestedCreate: () => undefined,
				RequestedReorder: () => undefined,
				RequestedView: () => undefined,
				RequestedCellAction: () => undefined,
				RequestedAddColumn: () => undefined,
				RequestedColumnAction: () => undefined,
				Selected: () => undefined,
			},
		}),
		h.output.attr("aria-label", "Archived rows").children(archived.join(", ")),
		AgentConfirm(h, {}),
	),
})

const main = BrowserHost.mount(App, {}, document.querySelector("main")!).pipe(
	Layer.provide(pageLayer({ allow: { actions: ["DataGrid.RequestedSelection", "DataGrid.ClickedAction"] } })),
	Layer.provide(confirmLayer()),
)
Effect.runFork(Layer.launch(main))
