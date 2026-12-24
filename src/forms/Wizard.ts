import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../Button.ts"
import { type Step, Stepper } from "../Stepper.ts"
import { type Style, sx, liveRegion } from "../Sx.ts"
import { color, corner, font, space, stroke, tracking, weight } from "../tokens.stylex.ts"
import { labels, localeSource } from "../Locale.ts"
import { wizardLabels } from "../locale/en/wizard.ts"

const { t } = labels(wizardLabels)

// FormWizard: a long form split into steps, such as onboarding or an import. The Stepper shows where
// someone is; each step validates only its own fields before Next; an optional step can be skipped;
// the last step reviews everything with a link back to each step; and progress can be kept (see
// Draft.ts) so a reload picks up at the same step.
//
//   FormWizard(h, {
//     id: "onboarding", steps, at: model.wizard,
//     onStep: (id) => Msg.PickedStep({ id }), onBack: Msg.ClickedBack(), onSkip: Msg.ClickedSkip(),
//     nextLabel: last ? "Create workspace" : "Continue",
//     children: stepBody,
//   })
//
// The wizard's own state is `WizardState`: the step, the steps reached and the ones skipped. The
// form's values live in one Form across every step; a step's Next touches that step's fields
// (`Form.touch`) and moves on only when `validated.passes(fields)`.

export const WizardState = /* @__PURE__ */ Schema.Struct({
	step: Schema.String,
	/** steps finished, by Next or Skip; each one can be gone back to */
	done: Schema.Array(Schema.String),
	skipped: Schema.Array(Schema.String),
})
export type WizardState = typeof WizardState.Type

export const startWizard = (steps: ReadonlyArray<Step>): WizardState => ({ step: steps[0]?.id ?? "", done: [], skipped: [] })

const indexIn = (steps: ReadonlyArray<Step>, id: string) => steps.findIndex((s) => s.id === id)

/** Finishes the current step and moves to the next. */
export const nextStep = (steps: ReadonlyArray<Step>, state: WizardState): WizardState => {
	const next = steps[indexIn(steps, state.step) + 1]
	return {
		step: next?.id ?? state.step,
		done: state.done.includes(state.step) ? state.done : [...state.done, state.step],
		skipped: state.skipped.filter((id) => id !== state.step),
	}
}

/** Skips an optional step: it counts as done, and the review says it was skipped. */
export const skipStep = (steps: ReadonlyArray<Step>, state: WizardState): WizardState => {
	const next = nextStep(steps, state)
	return { ...next, skipped: [...next.skipped, state.step] }
}

export const previousStep = (steps: ReadonlyArray<Step>, state: WizardState): WizardState => ({
	...state,
	step: steps[Math.max(0, indexIn(steps, state.step) - 1)]?.id ?? state.step,
})

/** Goes to a step already done, or the next one not done yet; never ahead of that. */
export const goToStep = (steps: ReadonlyArray<Step>, state: WizardState, id: string): WizardState => {
	const firstOpen = steps.findIndex((s) => !state.done.includes(s.id))
	const target = indexIn(steps, id)
	return target >= 0 && (state.done.includes(id) || target <= firstOpen) ? { ...state, step: id } : state
}

/** The id of a step's heading, which takes focus when the step changes. */
export const stepHeadingId = (wizard: string) => `${wizard}-step-title`

const styles = stylex.create({
	root: { display: "grid", gap: space.xxl, minInlineSize: 0, containerType: "inline-size", inlineSize: "100%" },
	body: { display: "grid", gap: space.xl, minInlineSize: 0 },
	head: { display: "grid", gap: space.xs },
	title: {
		margin: 0,
		fontSize: font.lg,
		fontWeight: weight.semibold,
		letterSpacing: tracking.title,
		color: color.fg,
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	lead: { margin: 0, fontSize: font.sm, color: color.muted, maxInlineSize: "65ch" },
	foot: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.sm,
		paddingBlockStart: space.xl,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	// in a narrow form the note takes its own line above the buttons, so Back and Continue share a row
	saved: {
		fontSize: font.xs,
		color: color.muted,
		marginInlineEnd: "auto",
		order: { default: 0, "@container (max-width: 479px)": -1 },
		flexBasis: { default: "auto", "@container (max-width: 479px)": "100%" },
	},
	end: { display: "flex", gap: space.sm, marginInlineStart: "auto" },
	// review: each step's answers under its title, with a way back to change them
	review: { display: "grid", gap: space.lg, margin: 0 },
	reviewGroup: { display: "grid", gap: space.sm, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: `calc(${corner.card} - 4px)` },
	reviewHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	reviewTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	reviewRows: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 480px)": "minmax(0, 12rem) minmax(0, 1fr)" }, columnGap: space.lg, rowGap: space.xs, margin: 0 },
	term: { fontSize: font.sm, color: color.muted },
	value: { margin: 0, marginBlockEnd: { default: space.sm, "@container (min-width: 480px)": 0 }, fontSize: font.sm, color: color.fg, overflowWrap: "anywhere" },
	empty: { color: color.faint },
})

export interface FormWizardOptions<M, C extends View.Input<M, unknown>> {
	/** the wizard's id: its heading and form ids start with it */
	readonly id: string
	readonly steps: ReadonlyArray<Step>
	readonly at: WizardState
	/** a sentence under the step's title */
	readonly lead?: string | undefined
	/** the current step's fields */
	readonly children: C
	/** go back to a step already done */
	readonly onStep: (id: string) => M
	/** Next and the last step's submit: the form's own submit, so Enter in a field does it too */
	readonly onSubmit: M
	readonly onBack: M
	/** shows Skip on an optional step */
	readonly onSkip?: M | undefined
	/** "Continue" by default */
	readonly nextLabel?: string | undefined
	/** a submit is in flight: Next waits */
	readonly busy?: boolean | undefined
	/** where saved progress stands: "Progress saved" */
	readonly saved?: string | undefined
	/** steps with an error to fix, as the Stepper marks them */
	readonly errors?: ReadonlyArray<string> | undefined
	readonly style?: Style | undefined
}

export const FormWizard = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: FormWizardOptions<M, C>) => {
	const index = indexIn(options.steps, options.at.step)
	const step = options.steps[index]
	const first = index <= 0
	const total = options.steps.length
	return h.div.attrs(sx(styles.root, options.style)).children(
		Stepper(h, {
			steps: options.steps,
			current: options.at.step,
			completed: options.at.done,
			...(options.errors === undefined ? {} : { errors: options.errors }),
			onCurrentChange: options.onStep,
			label: t(h, "wizard.setupSteps"),
		}),
		h.form
			.attrs({ id: `${options.id}-form`, novalidate: "", "aria-labelledby": stepHeadingId(options.id), "aria-busy": options.busy === true ? "true" : undefined, ...sx(styles.body) })
			.on("submit", options.onSubmit)
			.children(
				h.div.attrs(sx(styles.head)).children(
					// focus lands here when the step changes, so a screen reader reads where it is
					h.h2.attrs({ id: stepHeadingId(options.id), tabindex: "-1", ...sx(styles.title) }).children(step?.title ?? ""),
					options.lead === undefined ? null : h.p.attrs(sx(styles.lead)).children(options.lead),
				),
				options.children,
				h.div.attrs(sx(styles.foot)).children(
					first ? null : Button(h, {}).key("back").on("click", options.onBack).children(t(h, "wizard.back")),
					h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.saved) }).children(!(options.saved === undefined) ? options.saved : null),
					h.div.attrs(sx(styles.end)).children(
						step?.optional === true && options.onSkip !== undefined && index < total - 1
							? Button(h, { emphasis: "ghost" }).key("skip").on("click", options.onSkip).children(t(h, "wizard.skipForNow"))
							: null,
						Button(h, { tone: "primary", type: "submit" })
							// keyed, so the press on Skip never lands on this button when Skip leaves the row
							.key("next")
							.attrs({ "aria-disabled": options.busy === true ? "true" : undefined })
							.children(options.nextLabel ?? t(h, "wizard.continue")),
					),
				),
			),
	)
}

export interface ReviewGroup<M> {
	readonly step: Step
	readonly rows: ReadonlyArray<{ readonly label: string; readonly value: string }>
	readonly onEdit: M
	readonly skipped?: boolean | undefined
}

/** The last step: every step's answers, each with Edit to go back to it. */
export const WizardReview = <M>(h: Html.H<M>, groups: ReadonlyArray<ReviewGroup<M>>) =>
	h.div.attrs(sx(styles.review)).children(
		groups.map((group) =>
			h.section.key(group.step.id).attrs({ "aria-labelledby": `review-${group.step.id}`, ...sx(styles.reviewGroup) }).children(
				h.div.attrs(sx(styles.reviewHead)).children(
					h.h3.attrs({ id: `review-${group.step.id}`, ...sx(styles.reviewTitle) }).children(group.step.title),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": t(h, "wizard.editTitle", { title: group.step.title }) }).on("click", group.onEdit).children(t(h, "wizard.edit")),
				),
				group.skipped === true
					? h.p.attrs(sx(styles.value, styles.empty)).children(t(h, "wizard.skipped"))
					: h.dl.attrs(sx(styles.reviewRows)).children(
							group.rows.flatMap((row) => [
								h.dt.attrs(sx(styles.term)).children(row.label),
								h.dd.attrs(sx(styles.value, row.value === "" && styles.empty)).children(row.value === "" ? t(h, "wizard.notGiven") : row.value),
							]),
						),
			)),
	)
