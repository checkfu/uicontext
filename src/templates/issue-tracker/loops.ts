import { Command, Component, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { accepted, Outcome, pending, refused } from "../../domain/Outcome.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { CopyText } from "../../Clipboard.ts"
import { me } from "./domain/Issue.ts"
import { IssueTrackerRoute } from "./routes.ts"
import { LoopChange, loopProblem } from "./domain/Loops.ts"
import { ChangeLoop, ListIssueLoops, ListLoops, ReloadLoops } from "./queries/Loops.ts"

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

// ---- on an issue's page ------------------------------------------------------------------------------

export const IssueAutomationsMessage = UiSchema.TaggedEnum({
	PressedCopy: {},
	Copied: { name: Schema.String, copied: Schema.Boolean },
	PressedRetry: { run: Schema.String },
	/** a phone's row to the Loops screen */
	PressedLoops: {},
	Answered: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
})
export type IssueAutomationsMessage = typeof IssueAutomationsMessage.Type

const IssueAutomationsDefinition = Component.define({
	name: "TrackerIssueAutomations",
	props: Schema.Struct({ issue: Schema.String, title: Schema.String, now: Schema.String }),
	model: Schema.Struct({
		/** the branch name just copied, and whether the clipboard took it */
		copied: Schema.NullOr(Schema.Struct({ name: Schema.String, copied: Schema.Boolean })),
		outcome: Schema.NullOr(Outcome),
	}),
	message: IssueAutomationsMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { loops: { query: ListIssueLoops, args: ({ props }) => ({ issue: props.issue }) } },
})

/** A git branch for the issue: "kwame/web-12-export-invoices-as-csv". */
export const branchName = (key: string, title: string, person: string) => {
	const words = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "")
	const cut = words.length <= 40 ? words : words.slice(0, 40).replace(/-[^-]*$/u, "")
	return `${person.toLowerCase().split(" ")[0]}/${key.toLowerCase()}${cut === "" ? "" : `-${cut}`}`
}

/** An issue's automations: its git branch to copy, what loops did on it and which watch it. */
export const IssueAutomationsLogic = IssueAutomationsDefinition.logic({
	init: () => ({ copied: null, outcome: null }),
	update: ($, message) => {
		switch (message._tag) {
			case "PressedCopy": {
				const name = branchName($.props.issue, $.props.title, me.name)
				return $.run(CopyText.make({ text: name }).pipe(Command.map((copied) => IssueAutomationsMessage.Copied({ name, copied }))))
			}
			case "Copied": return $.evolve({ copied: { name: message.name, copied: message.copied } })
			case "PressedRetry": {
				const request = `retry:${message.run}`
				return $.evolve({ outcome: pending(request) }).run(ChangeLoop.make({ change: { _tag: "Retry", run: message.run } }).pipe(Command.match({
					onSuccess: () => IssueAutomationsMessage.Answered({ request }),
					onFailure: ({ reason }) => IssueAutomationsMessage.Refused({ request, reason }),
				})))
			}
			case "PressedLoops": return $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Loops()).pipe(Command.asNoop))
			case "Answered": return $.evolve({ outcome: accepted(message.request) })
			case "Refused": return $.evolve({ outcome: refused(message.request, message.reason) })
		}
	},
})
