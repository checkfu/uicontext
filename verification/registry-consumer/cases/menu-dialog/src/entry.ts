import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { Menu } from "effect/ui/kit"
import { Effect, Layer, Schema } from "effect"
import { Dialog } from "./ui/uicontext/components/Dialog.ts"
import { Detail } from "./ui/uicontext/components/Detail.ts"
import "./base.css"

const parameters = new URLSearchParams(location.search)
const direct = parameters.get("composition") === "menu"
document.documentElement.style.colorScheme = parameters.get("theme") === "dark" ? "dark" : "light"

const options = [{ value: "todo", label: "Todo" }, { value: "doing", label: "In Progress" }, { value: "done", label: "Done" }]
const Message = UiSchema.TaggedEnum({
	Opened: {}, Closed: {}, OpenedMenu: {}, ClosedMenu: {},
	Edited: { stage: Schema.String }, Queried: { query: Schema.String },
})
const App = Html.component({
	name: "RegistryMenuDialog",
	model: Schema.Struct({ open: Schema.Boolean, menu: Schema.Boolean, query: Schema.String, stage: Schema.String, writes: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ open: false, menu: false, query: "", stage: "todo", writes: 0 }),
	update: {
		Opened: ($) => $.evolve({ open: true }),
		Closed: ($) => $.evolve({ open: false, menu: false, query: "" }),
		OpenedMenu: ($) => $.evolve({ menu: true }),
		ClosedMenu: ($) => $.evolve({ menu: false, query: "" }),
		Edited: ($, { stage }) => $.evolve({ menu: false, query: "", stage, writes: $.model.writes + 1 }),
		Queried: ($, { query }) => $.evolve({ query }),
	},
	view: (h, model) => h.div.children(
		h.button.on("click", Message.Opened()).children("Expand record"),
		model.open && Dialog(h, {
			open: true, title: "Expanded record", hideTitle: true, size: "lg", onOpenChange: () => Message.Closed(),
			children: [direct ? Menu(h, {
				props: { open: model.menu, query: model.query, autoHighlight: "always", items: options },
				onEmit: {
					RequestedOpen: () => Message.OpenedMenu(), RequestedClose: () => Message.ClosedMenu(),
					RequestedQuery: ({ query }) => Message.Queried({ query }), Picked: ({ value }) => Message.Edited({ stage: value }),
					Highlighted: () => undefined, Settled: () => undefined,
				},
				view: (menu) => h.div.children(
					menu.trigger({ element: h.button }).attrs({ "aria-label": `Stage: ${options.find((option) => option.value === model.stage)?.label}` }).children("Stage"),
					menu.positioner(h.div).children(menu.popup(h.div).children(
						menu.input(h.input).attrs({ "aria-label": "Filter stage" }),
						menu.list(h.div).children(...options.map((option) =>
							menu.item({ element: h.div, value: option.value }).children(option.label),
						)),
					)),
				),
			}) : Detail(h, {
				key: "record",
				props: {
					record: { id: "record", title: "Example record", values: { stage: model.stage } },
					fields: [{ key: "stage", label: "Stage", kind: "select", options }],
				},
				onEmit: {
					RequestedEdit: ({ key, value }) => key === "stage" && typeof value === "string"
						? Message.Edited({ stage: value }) : undefined,
					RequestedAction: () => undefined,
					RequestedOpen: () => undefined,
					RequestedNewChoice: () => undefined,
				},
			})],
		}),
		h.output.attrs({ "aria-label": "Writes" }).children(String(model.writes)),
	),
})

Effect.runFork(Layer.launch(BrowserHost.mount(App, {}, document.querySelector("main")!)))
