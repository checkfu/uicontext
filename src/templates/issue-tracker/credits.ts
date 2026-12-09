import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { AiFeature, type CreditChange, CURRENCY, dollars, type SpendLimit, SpendPeriod, type SpendScope, periodLabel, scopeLabel, UsageRange } from "./domain/Credits.ts"
import { personName, people } from "./domain/Workspace.ts"
import { ChangeCredits, GetCredits } from "./queries/Credits.ts"

// AI credits in Settings, for the browser and the phone: the balance by pool and each grant with its
// expiry, adding credits, the automatic reload, spend limits (the kit's Usage Limit, in dollars), the
// switches that turn a feature off, and what was spent. Each change goes to `Credits`, which refuses
// with a sentence. The hosts draw it: ./components/Credits.ts and ./native/screens/Credits.ts.

export const CreditsMessage = UiSchema.TaggedEnum({
	EditedTopUp: { value: Schema.String },
	PressedTopUp: {},
	ToggledReload: { on: Schema.Boolean },
	EditedReload: { field: Schema.Literals(["below", "add"]), value: Schema.String },
	PressedSaveReload: {},
	EditedLimit: { field: Schema.Literals(["scope", "cap", "period"]), value: Schema.String },
	PressedAddLimit: {},
	/** a limit's editor asked for a new cap, or to remove it */
	ChangedLimit: { id: Schema.String, cap: Schema.NullOr(Schema.Number) },
	ToggledFeature: { feature: Schema.String, on: Schema.Boolean },
	PickedUsageRange: { value: Schema.String },
	Settled: { change: Schema.String, text: Schema.String },
	Refused: { change: Schema.String, reason: Schema.String },
})
export type CreditsMessage = typeof CreditsMessage.Type

/** what the last change said, beside the form it came from (`at`: the change's tag) */
const Notice = Schema.Struct({ tone: Schema.Literals(["success", "danger"]), text: Schema.String, at: Schema.String })

const CreditsDefinition = Component.define({
	name: "TrackerCredits",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({
		topUp: Schema.String,
		/** the reload as the admin is changing it; null until they touch it */
		reload: Schema.NullOr(Schema.Struct({ on: Schema.Boolean, below: Schema.String, add: Schema.String })),
		limit: Schema.Struct({ scope: Schema.String, cap: Schema.String, period: SpendPeriod }),
		busy: Schema.Boolean,
		notice: Schema.NullOr(Notice),
		/** how far back the spending shows */
		usage: UsageRange,
	}),
	message: CreditsMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { credits: { query: GetCredits, args: () => ({}) } },
})

const amountOf = (text: string) => Number(text.replaceAll(/[\s$,]/gu, ""))
/** The scopes a new limit may bind, as a picker's options: "workspace", "person:<id>", "feature:<feature>". */
export const scopeOptions: ReadonlyArray<{ readonly value: string; readonly label: string }> = [
	{ value: "workspace", label: "Workspace" },
	...people.map((p) => ({ value: `person:${p.id}`, label: p.name })),
	...AiFeature.literals.map((f) => ({ value: `feature:${f}`, label: scopeLabel({ _tag: "Feature", feature: f }, personName) })),
]
const scopeFrom = (value: string): SpendScope | null => {
	if (value === "workspace") return { _tag: "Workspace" }
	const [kind, id = ""] = value.split(":")
	if (kind === "person" && people.some((p) => p.id === id)) return { _tag: "Person", person: id }
	const feature = AiFeature.literals.find((f) => f === id)
	return kind === "feature" && feature !== undefined ? { _tag: "Feature", feature } : null
}

const send = (change: CreditChange, done: string) => ChangeCredits.make({ change }).pipe(Command.match({
	onSuccess: () => CreditsMessage.Settled({ change: change._tag, text: done }),
	onFailure: ({ reason }) => CreditsMessage.Refused({ change: change._tag, reason }),
}))

/** The panel with no view; the browser and the phone finish it with their own. */
export const CreditsLogic = CreditsDefinition.logic({
	init: () => ({ topUp: "", reload: null, limit: { scope: "workspace", cap: "", period: "monthly" as const }, busy: false, notice: null, usage: "month" as const }),
	update: ($, message) => {
		const credits = AsyncResult.isSuccess($.queries.credits) ? $.queries.credits.value : null
		const reload = $.model.reload ?? (credits === null ? { on: false, below: "", add: "" } : { on: credits.reload.on, below: String(credits.reload.below), add: String(credits.reload.add) })
		const go = (change: CreditChange, done: string) => ($.model.busy ? $.model : $.evolve({ busy: true, notice: null }).run(send(change, done)))
		switch (message._tag) {
			case "EditedTopUp": return $.evolve({ topUp: message.value, notice: null })
			case "PressedTopUp": {
				const amount = amountOf($.model.topUp)
				return go({ _tag: "TopUp", amount }, `Added ${Number.isFinite(amount) ? dollars(amount) : ""} in credits.`)
			}
			case "ToggledReload": return $.evolve({ reload: { ...reload, on: message.on }, notice: null })
			case "EditedReload": return $.evolve({ reload: { ...reload, [message.field]: message.value }, notice: null })
			case "PressedSaveReload": return go({ _tag: "Reload", on: reload.on, below: amountOf(reload.below), add: amountOf(reload.add) }, reload.on ? "Automatic reload is on." : "Automatic reload is off.")
			case "EditedLimit": {
				const limit = message.field === "period"
					? { ...$.model.limit, period: SpendPeriod.literals.find((p) => p === message.value) ?? $.model.limit.period }
					: { ...$.model.limit, [message.field]: message.value }
				return $.evolve({ limit, notice: null })
			}
			case "PressedAddLimit": {
				const scope = scopeFrom($.model.limit.scope)
				if (scope === null) return $.model
				return go({ _tag: "SetLimit", scope, cap: amountOf($.model.limit.cap), period: $.model.limit.period }, `Set a ${periodLabel[$.model.limit.period].replace("this ", "")} limit for ${scopeLabel(scope, personName)}.`)
			}
			case "ChangedLimit": {
				const limit = credits?.limits.find((l) => l.id === message.id)
				if (limit === undefined) return $.model
				return message.cap === null
					? go({ _tag: "ClearLimit", id: limit.id }, `Removed the ${scopeLabel(limit.scope, personName)} limit.`)
					: go({ _tag: "SetLimit", scope: limit.scope, cap: message.cap, period: limit.period }, `The ${scopeLabel(limit.scope, personName)} limit is now ${dollars(message.cap)}.`)
			}
			case "PickedUsageRange": {
				const usage = UsageRange.literals.find((r) => r === message.value)
				return usage === undefined ? $.model : $.evolve({ usage })
			}
			case "ToggledFeature": {
				const feature = AiFeature.literals.find((f) => f === message.feature)
				return feature === undefined ? $.model : go({ _tag: "Switch", feature, on: message.on }, "")
			}
			case "Settled": {
				// a top-up or a new limit clears its field; the saved reload is what the page shows next
				const cleared = message.change === "TopUp" ? { topUp: "" } : message.change === "SetLimit" ? { limit: { ...$.model.limit, cap: "" } } : message.change === "Reload" ? { reload: null } : {}
				return $.evolve({ ...cleared, busy: false, notice: message.text === "" ? null : { tone: "success" as const, text: message.text, at: message.change } })
			}
			case "Refused": return $.evolve({ busy: false, notice: { tone: "danger", text: message.reason, at: message.change } })
		}
	},
})

/** What the kit's Usage Limit shows for a spend limit: dollars, the period, and what happens at it. */
export const limitProps = (limit: SpendLimit) => ({
	agentId: `spend-limit-${limit.id}`,
	label: scopeLabel(limit.scope, personName),
	used: limit.spent,
	limit: limit.cap,
	unit: "dollars",
	currency: CURRENCY,
	period: periodLabel[limit.period],
	atLimit: limit.scope._tag === "Workspace" ? "New AI runs stop until the period ends. Running work finishes." : "Runs it covers stop until the period ends.",
	can: ["edit" as const, "clear" as const],
	min: 1,
	step: 1,
})

/** The reload as the form shows it: the admin's changes, else what's saved. */
export const reloadShown = (model: { readonly reload: { readonly on: boolean; readonly below: string; readonly add: string } | null }, saved: { readonly on: boolean; readonly below: number; readonly add: number }) =>
	model.reload ?? { on: saved.on, below: String(saved.below), add: String(saved.add) }

/** The last change's word, for the form it came from: a limit's change shows under the limits. */
export const noticeAt = (model: { readonly notice: { readonly tone: "success" | "danger"; readonly text: string; readonly at: string } | null }, ...at: ReadonlyArray<string>) =>
	model.notice !== null && at.includes(model.notice.at) ? model.notice : null
