import { UiSchema } from "@effect/ui"
import { BrowserHost, Html } from "@effect/ui/html"
import { Effect, Layer, Schema } from "effect"
import { Composer, ComposerSubmissionOutcome } from "./ui/uicontext/components/kit/Composer.ts"
import "./base.css"

const Message = UiSchema.TaggedEnum({
	Submitted: { request: Schema.String, text: Schema.String },
	Resolved: { refused: Schema.NullOr(Schema.String) },
})

const App = Html.component({
	name: "InstalledComposer",
	model: Schema.Struct({
		request: Schema.NullOr(Schema.String),
		outcome: Schema.NullOr(ComposerSubmissionOutcome),
		text: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({ request: null, outcome: null, text: "" }),
	update: {
		Submitted: ($, { request, text }) => $.evolve({ request, text }),
		Resolved: ($, { refused }) => $.model.request === null
			? $.model
			: $.evolve({ outcome: { request: $.model.request, refused } }),
	},
	view: (h, model) => h.div.children(
		Composer(h, {
			props: { label: "Message", submissionOutcome: model.outcome },
			onEmit: {
				Sent: ({ request, text }) => request === undefined ? undefined : Message.Submitted({ request, text }),
				Attached: () => undefined,
			},
		}),
		h.output.attr("data-request", model.request ?? "").children(model.text),
		h.button.attr("type", "button").on("click", Message.Resolved({ refused: "The session is full." })).children("Refuse"),
		h.button.attr("type", "button").on("click", Message.Resolved({ refused: null })).children("Accept"),
	),
})

Effect.runFork(Layer.launch(BrowserHost.mount(App, {}, document.querySelector("main")!)))
