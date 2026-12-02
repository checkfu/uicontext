import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Schema } from "effect"
import * as Agent from "../../../src/agent/Agent.ts"
import { AgentConfirm } from "../../../src/agent/AgentConfirm.ts"
import { callTool, outcomeOf } from "../examples/_shared/agent.ts"
import { Button } from "../../../src/Button.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// AgentConfirm: a consequential agent step waits for a person. "Run as an agent" calls page_act
// through the page's own tools, exactly as a browser agent would, and the dialog
// asks before the trash is emptied.

const Message = UiSchema.TaggedEnum({
	ClickedEmpty: {},
	ClickedRestore: {},
	ClickedRunAsAgent: {},
	CompletedRunAsAgent: { outcome: Schema.String },
})

type Model = { readonly items: number; readonly outcome: string | null }

const TrashAgent = Agent.contract({
	component: "DemoTrash",
	message: Message,
	id: () => "gallery-trash",
	label: () => "Gallery trash",
	snapshot: { schema: Schema.Struct({ items: Schema.Number }), from: (model: Model) => ({ items: model.items }) },
	actions: {
		ClickedEmpty: {
			description: "Delete every item in the trash, for good",
			enabled: (model) => model.items > 0,
			consequential: true,
			target: (model) => ({ items: model.items }),
		},
		ClickedRestore: { description: "Put the items back" },
	},
})

const RunAsAgent = Command.make("RunAsAgent", { args: { items: Schema.Number } }, ({ items }) =>
	// the page's own tools, as a browser agent calls them: this works without WebMCP too
	callTool("page_act", { steps: [{ id: "gallery-trash", action: "ClickedEmpty", target: { items } }] }, [
		"DemoTrash.*",
	]).pipe(
		Effect.map((result) => Message.CompletedRunAsAgent({ outcome: outcomeOf(result, { done: "The agent emptied the trash.", denied: "Denied. The trash keeps its items." }) })),
	),
)

export const AgentConfirmSection = Html.component({
	name: "AgentConfirmSection",
	model: Schema.Struct({ items: Schema.Number, outcome: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ items: 12, outcome: null }),
	subscriptions: ($) => [TrashAgent($)],
	update: {
		ClickedEmpty: ($) => $.evolve({ items: 0 }),
		ClickedRestore: ($) => $.evolve({ items: 12, outcome: null }),
		ClickedRunAsAgent: ($) => $.evolve({ outcome: "Waiting for you…" }).run(RunAsAgent.make({ items: $.model.items })),
		CompletedRunAsAgent: ($, { outcome }) => $.evolve({ outcome }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Agent confirm",
			children: [
				h.div.attrs(sx(gallery.row)).children(
					h.span.attrs(sx(gallery.note)).children(`Trash: ${model.items} items`),
					Button(h, { tone: "accent" })
						.disabled(model.items === 0)
						.on("click", Message.ClickedRunAsAgent())
						.children("Run “empty the trash” as an agent"),
					Button(h, {}).on("click", Message.ClickedRestore()).children("Restore"),
				),
				model.outcome !== null && h.p.attrs({ role: "status", ...sx(gallery.note) }).children(model.outcome),
				AgentConfirm(h, {}),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
