import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { retryWaits } from "./domain/RunPolicy.ts"
import { Input, Select } from "./FormControls.ts"
import { pauseChoicesOf, retryChoices, RunPolicyEvents, RunPolicyLogic, RunPolicyMessage, RunPolicyProps } from "./RunPolicy.core.ts"
import { labels } from "./Locale.ts"
import { runPolicyLabels } from "./locale/en/runPolicy.ts"
import { sx } from "./Sx.ts"
import { color, font, space } from "./tokens.stylex.ts"

// Run policy: what an automation does on its own when runs fail. Retries with longer waits, turning
// itself off after failures in a row, a budget per run, and (when the policy has `watch`) an
// assistant proposing a fix for each failed run, as labelled rows. When the policy has turned it
// off, a notice says why, with Turn on.
//
//   RunPolicy(h, { props: { label: "Lead intake's runs", policy: workflow.policy, paused: workflow.paused },
//     onEmit: only({ RequestedPolicy: ({ policy }) => Msg.UpdatedPolicy({ policy }), RequestedTurnOn: () => Msg.TurnedOn() }) })

export { RunPolicyEvents, RunPolicyProps }

const { t } = labels(runPolicyLabels)

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minWidth: 0, margin: 0, padding: 0, borderWidth: 0 },
	row: { display: "grid", gap: space.xs, fontSize: font.sm, color: color.fg },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
	check: { display: "flex", alignItems: "center", gap: space.sm, minHeight: { default: null, "@media (pointer: coarse)": 44 }, fontSize: font.sm, color: color.fg },
	budget: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	amount: { inlineSize: "8rem" },
	paused: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
})

const times = (h: Parameters<typeof t>[0], n: number) =>
	n === 0 ? t(h, "runPolicy.dontRetry") : n === 1 ? t(h, "runPolicy.once") : n === 2 ? t(h, "runPolicy.twice") : t(h, "runPolicy.nTimes", { n })
const waitsText = (h: Parameters<typeof t>[0], waits: ReadonlyArray<number>) =>
	t(h, "runPolicy.afterWaits", { waits: waits.map((n) => t(h, "runPolicy.minutes", { n })).reduce((first, next) => t(h, "runPolicy.thenMinutes", { first, next })) })

export const RunPolicy = /* @__PURE__ */ Html.component(RunPolicyLogic).make({
	view: (h, model) => {
		const p = h.props
		const policy = p.policy
		const locked = p.editable === false
		const waits = retryWaits(policy.retries)
		const budgetId = h.id("run-policy-budget")
		const watchHint = h.id("run-policy-watch")
		return h.fieldset.attrs({ "aria-label": p.label, ...sx(styles.root) }).children(
			p.paused != null &&
				Callout(h, { tone: "warning" }, h.div.attrs(sx(styles.paused)).children(
					h.span.children(p.paused),
					!locked && Button(h, { size: "sm" }).on("click", RunPolicyMessage.ClickedTurnOn()).children(t(h, "runPolicy.turnOn")),
				)),
			h.label.attrs(sx(styles.row)).children(
				t(h, "runPolicy.retryAFailedRun"),
				Select(h, { size: "sm" })
					.attrs({ disabled: locked ? "" : undefined })
					.value(String(policy.retries))
					.on("change", ({ value }) => RunPolicyMessage.PickedRetries({ retries: Number(value) }))
					.children(...retryChoices.map((n) => h.option.key(String(n)).attrs({ value: String(n) }).children(times(h, n)))),
				waits.length > 0 && h.p.attrs(sx(styles.hint)).children(waitsText(h, waits)),
			),
			h.label.attrs(sx(styles.row)).children(
				t(h, "runPolicy.turnOffAfter"),
				Select(h, { size: "sm" })
					.attrs({ disabled: locked ? "" : undefined })
					.value(String(policy.pauseAfter ?? 0))
					.on("change", ({ value }) => RunPolicyMessage.PickedPauseAfter({ after: Number(value) }))
					.children(
						h.option.key("0").attrs({ value: "0" }).children(t(h, "runPolicy.never")),
						...pauseChoicesOf(p).map((n) => h.option.key(String(n)).attrs({ value: String(n) }).children(t(h, "runPolicy.failuresInARow", { n }))),
					),
			),
			h.div.attrs(sx(styles.row)).children(
				h.label.attrs(sx(styles.check)).children(
					h.input
						.attrs({ type: "checkbox", disabled: locked ? "" : undefined })
						.checked(policy.budget !== null)
						.on("change", ({ checked }) => RunPolicyMessage.ToggledBudget({ on: checked })),
					t(h, "runPolicy.stopOverBudget"),
				),
				policy.budget !== null &&
					h.div.attrs(sx(styles.budget)).children(
						Input(h, { size: "sm", style: styles.amount })
							.attrs({ id: budgetId, type: "number", min: "1", inputmode: "numeric", "aria-label": t(h, "runPolicy.budgetIn", { unit: policy.unit }), disabled: locked ? "" : undefined })
							.value(model.budget)
							.on("input", ({ value }) => RunPolicyMessage.TypedBudget({ text: value }))
							.on("change", () => RunPolicyMessage.CommittedBudget()),
						t(h, "runPolicy.perRun", { unit: policy.unit }),
					),
			),
			policy.watch !== undefined &&
				h.div.attrs(sx(styles.row)).children(
					h.label.attrs(sx(styles.check)).children(
						h.input
							.attrs({ type: "checkbox", disabled: locked ? "" : undefined, "aria-describedby": watchHint })
							.checked(policy.watch)
							.on("change", ({ checked }) => RunPolicyMessage.ToggledWatch({ on: checked })),
						t(h, "runPolicy.proposeFixes"),
					),
					h.p.attrs({ id: watchHint, ...sx(styles.hint) }).children(t(h, "runPolicy.proposeFixesHint", { name: p.assistant ?? "The assistant" })),
				),
		)
	},
})
