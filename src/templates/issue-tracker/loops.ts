import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { accepted, Outcome, pending, refused } from "../../domain/Outcome.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { LoopChange, loopProblem } from "./domain/Loops.ts"
import { ChangeLoop, ListLoops, ReloadLoops } from "./queries/Loops.ts"

// The Loops page's behavior, the same in the browser (pages/loops/LoopsPage.ts) and on a phone
// (native/screens/Loops.ts): the list, one loop open in the kit's settings form with its runs, and
// New loop. Each change is a request; its answer comes back as `outcome`, by the request's name.

export const LoopsMessage = UiSchema.TaggedEnum({
	Opened: { loop: Schema.NullOr(Schema.String) },
	PressedNew: { open: Schema.Boolean },
	TypedNew: { field: Schema.Literals(["name", "instructions"]), value: Schema.String },
	SubmittedNew: {},
	Asked: { request: Schema.String, change: LoopChange },
	Answered: { request: Schema.String, id: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	PressedRetry: {},
})
export type LoopsMessage = typeof LoopsMessage.Type

const LoopsDefinition = Component.define({
	name: "TrackerLoops",
	props: Schema.Struct({
		now: Schema.String,
		/** the phone's large title, as native/LargeTitle.ts's PageProp; the browser leaves it out */
		page: Schema.optional(Schema.Struct({ title: Schema.String, scroll: Schema.String, ground: Schema.optional(Schema.Literal("grouped")), past: Schema.optional(Schema.Number) })),
	}),
	model: Schema.Struct({
		open: Schema.NullOr(Schema.String),
		creating: Schema.Boolean,
		name: Schema.String,
		instructions: Schema.String,
		outcome: Schema.NullOr(Outcome),
	}),
	message: LoopsMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { loops: { query: ListLoops, args: () => ({}) } },
})

/** A change, as the request it is: the answer comes back under `request`. */
export const ask = (request: string, change: LoopChange) => LoopsMessage.Asked({ request, change })

const run = (request: string, change: LoopChange) =>
	ChangeLoop.make({ change }).pipe(Command.match({
		onSuccess: (id) => LoopsMessage.Answered({ request, id }),
		onFailure: ({ reason }) => LoopsMessage.Refused({ request, reason }),
	}))

export const LoopsLogic = LoopsDefinition.logic({
	init: () => ({ open: null, creating: false, name: "", instructions: "", outcome: null }),
	update: ($, message) => {
		switch (message._tag) {
			case "Opened": return $.evolve({ open: message.loop, outcome: null })
			case "PressedNew": return $.evolve({ creating: message.open, name: "", instructions: "", outcome: null })
			case "TypedNew": return $.evolve(message.field === "name" ? { name: message.value } : { instructions: message.value })
			case "SubmittedNew": {
				const problem = loopProblem($.model.name, $.model.instructions)
				if (problem !== null) return $.evolve({ outcome: refused("create", problem) })
				return $.evolve({ outcome: pending("create") }).run(run("create", { _tag: "Create", name: $.model.name, instructions: $.model.instructions }))
			}
			case "Asked": return $.evolve({ outcome: pending(message.request) }).run(run(message.request, message.change))
			case "Answered": {
				if (message.request === "create") return $.evolve({ creating: false, open: message.id, outcome: null })
				if (message.request === "delete") return $.evolve({ open: null, outcome: null })
				return $.evolve({ outcome: accepted(message.request) })
			}
			case "Refused": return $.evolve({ outcome: refused(message.request, message.reason) })
			case "PressedRetry": return $.run(ReloadLoops.make())
		}
	},
})
