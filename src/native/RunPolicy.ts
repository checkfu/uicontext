import * as Native from "@effect/ui-native/Native"
import { retryWaits } from "../domain/RunPolicy.ts"
import { pauseChoicesOf, retryChoices, RunPolicyLogic, RunPolicyMessage } from "../RunPolicy.core.ts"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { Chip } from "./Chip.ts"
import { Switch } from "./Switch.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"
import { labels } from "../locale/labels.ts"
import { runPolicyLabels } from "../locale/en/runPolicy.ts"

export { RunPolicyEvents, RunPolicyProps } from "../RunPolicy.core.ts"

const { t } = labels(runPolicyLabels)

// A run policy on a phone: the browser's rows (../RunPolicy.core.ts) as rows of choices, with the
// budget a number field that keeps its value on Done, and proposing fixes a switch.
//
//   RunPolicy(h, { key: "policy", props: { label: "Lead intake's runs", policy, paused },
//     onEmit: { RequestedPolicy: ({ policy }) => Msg.UpdatedPolicy({ policy }), RequestedTurnOn: () => Msg.TurnedOn() } })

const styles = themed((t) => ({
	root: { gap: t.space.lg, alignSelf: "stretch" },
	section: { gap: t.space.sm },
	heading: { ...t.type.control, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.muted },
	wrap: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
} as const))

const times = (h: Parameters<typeof t>[0], n: number) =>
	n === 0 ? t(h, "runPolicy.dontRetry") : n === 1 ? t(h, "runPolicy.once") : n === 2 ? t(h, "runPolicy.twice") : t(h, "runPolicy.nTimes", { n })
const waitsText = (h: Parameters<typeof t>[0], waits: ReadonlyArray<number>) =>
	t(h, "runPolicy.afterWaits", { waits: waits.map((n) => t(h, "runPolicy.minutes", { n })).reduce((first, next) => t(h, "runPolicy.thenMinutes", { first, next })) })

export const RunPolicy = /* @__PURE__ */ Native.component(RunPolicyLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const policy = props.policy
		const locked = props.editable === false
		const waits = retryWaits(policy.retries)
		const choices = (heading: string, value: number, options: ReadonlyArray<{ readonly value: number; readonly label: string }>, picked: (value: number) => typeof RunPolicyMessage.Type) =>
			h.view.style(s.section).prop("role", "radiogroup").prop("accessibilityLabel", heading).children(
				h.text.style(s.heading).prop("role", "heading").children(heading),
				h.view.style(s.wrap).children(options.map((o) => Chip(h, { label: o.label, selected: o.value === value, ...(locked ? {} : { onPress: picked(o.value) }) }).key(String(o.value)))),
			)
		return h.view.style(s.root).prop("testID", "run-policy").prop("accessibilityLabel", props.label).children(
			props.paused != null &&
				h.view.style(s.section).children(
					Callout(h, { tone: "warning" }, props.paused),
					!locked && Button(h, { label: t(h, "runPolicy.turnOn"), size: "sm", onPress: RunPolicyMessage.ClickedTurnOn(), testID: "run-policy-turn-on" }),
				),
			choices(t(h, "runPolicy.retryAFailedRun"), policy.retries, retryChoices.map((n) => ({ value: n, label: times(h, n) })), (retries) => RunPolicyMessage.PickedRetries({ retries })),
			waits.length > 0 && h.text.style(s.hint).children(waitsText(h, waits)),
			choices(
				t(h, "runPolicy.turnOffAfter"),
				policy.pauseAfter ?? 0,
				[{ value: 0, label: t(h, "runPolicy.never") }, ...pauseChoicesOf(props).map((n) => ({ value: n, label: t(h, "runPolicy.failuresInARow", { n }) }))],
				(after) => RunPolicyMessage.PickedPauseAfter({ after }),
			),
			Switch(h, { key: "budget", label: t(h, "runPolicy.stopOverBudget"), checked: policy.budget !== null, disabled: locked, onToggle: (on) => RunPolicyMessage.ToggledBudget({ on }) }),
			policy.budget !== null &&
				TextField(h, {
					label: t(h, "runPolicy.budgetIn", { unit: policy.unit }),
					value: model.budget,
					keyboard: "numeric",
					returnKey: "done",
					disabled: locked,
					onChange: (text) => RunPolicyMessage.TypedBudget({ text }),
					onSubmit: RunPolicyMessage.CommittedBudget(),
					testID: "run-policy-budget",
				}),
			policy.watch !== undefined &&
				Switch(h, {
					key: "watch",
					label: t(h, "runPolicy.proposeFixes"),
					description: t(h, "runPolicy.proposeFixesHint", { name: props.assistant ?? "The assistant" }),
					checked: policy.watch,
					disabled: locked,
					onToggle: (on) => RunPolicyMessage.ToggledWatch({ on }),
					testID: "run-policy-watch",
				}),
		)
	},
})
