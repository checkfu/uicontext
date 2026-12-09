import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { aiFeatures, type ShowFilter } from "./domain/AiActivity.ts"
import { AnswerHeld, GetAiActivity, RateAi, RevertAi } from "./queries/AiActivity.ts"

// The AI activity log, for the browser's Settings page and the phone's: the writes that wait for a person, then
// what the AI changed by run, each change with its before and after. A person approves or declines a held write,
// puts back one change or a whole run, and rates what a run did. The hosts draw it.

export const AiActivityMessage = UiSchema.TaggedEnum({
	PickedFeature: { value: Schema.String },
	PickedShow: { value: Schema.String },
	PressedRevert: { run: Schema.String, change: Schema.NullOr(Schema.String) },
	PressedAnswer: { id: Schema.String, approve: Schema.Boolean },
	PressedRate: { run: Schema.String, rating: Schema.NullOr(Schema.Literals(["up", "down"])) },
	Settled: { request: Schema.String, text: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
})
export type AiActivityMessage = typeof AiActivityMessage.Type

const Notice = Schema.Struct({ tone: Schema.Literals(["success", "danger"]), text: Schema.String })

const AiActivityDefinition = Component.define({
	name: "TrackerAiActivity",
	props: Schema.Struct({}),
	model: Schema.Struct({
		feature: Schema.String,
		show: Schema.Literals(["all", "open", "reverted"]),
		/** the request in flight: a run, a change or a held write's id */
		busy: Schema.NullOr(Schema.String),
		notice: Schema.NullOr(Notice),
	}),
	message: AiActivityMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { activity: { query: GetAiActivity, args: () => ({}) } },
})

const answered = (request: string) => Command.match({
	onSuccess: (text: string) => AiActivityMessage.Settled({ request, text }),
	onFailure: ({ reason }: { readonly reason: string }) => AiActivityMessage.Refused({ request, reason }),
})

export const featureOptions = [{ value: "all", label: "Every feature" }, ...aiFeatures]

/** The log with no view; the browser and the phone finish it with their own. */
export const AiActivityLogic = AiActivityDefinition.logic({
	init: () => ({ feature: "all", show: "all" as ShowFilter, busy: null, notice: null }),
	update: ($, message) => {
		switch (message._tag) {
			case "PickedFeature": return $.evolve({ feature: message.value })
			case "PickedShow": return message.value === "all" || message.value === "open" || message.value === "reverted" ? $.evolve({ show: message.value }) : $.model
			case "PressedRevert": {
				const request = message.change ?? message.run
				if ($.model.busy !== null) return $.model
				return $.evolve({ busy: request, notice: null }).run(RevertAi.make({ run: message.run, change: message.change }).pipe(answered(request)))
			}
			case "PressedAnswer": {
				if ($.model.busy !== null) return $.model
				return $.evolve({ busy: message.id, notice: null }).run(AnswerHeld.make({ id: message.id, approve: message.approve }).pipe(answered(message.id)))
			}
			case "PressedRate":
				return $.run(RateAi.make({ run: message.run, rating: message.rating }).pipe(Command.match({
					onSuccess: () => AiActivityMessage.Settled({ request: "", text: message.rating === null ? "" : "Thanks. That helps tune the AI." }),
					onFailure: ({ reason }) => AiActivityMessage.Refused({ request: "", reason }),
				})))
			case "Settled": return $.evolve({ busy: null, notice: message.text === "" ? null : { tone: "success", text: message.text } })
			case "Refused": return $.evolve({ busy: null, notice: { tone: "danger", text: message.reason } })
		}
	},
})

/** "Priority", from the field's activity word. */
export const fieldWord = (label: string) => label.charAt(0).toUpperCase() + label.slice(1)
