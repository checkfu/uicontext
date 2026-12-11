import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { type Step, type StepStatus, stepStatus, stepWords } from "../Stepper.core.ts"
import { labels } from "../locale/labels.ts"
import { stepperLabels } from "../locale/en/stepper.ts"
import { Icon } from "./Icon.ts"
import { mix, themed, themeOf, pressFeedback } from "./Theme.ts"

const { t } = labels(stepperLabels)

// Where someone is in a flow of steps on a phone: a sign-up, an import, a workspace's setup. Each
// step is complete, current, upcoming, or has an error to fix. Steps already reached are buttons
// that go back. Across the top, the markers sit in a row with the current step's words under them;
// as a checklist, each step has its words and the current one its content.
//
//   Stepper(h, { steps, current: model.step, onCurrentChange: (id) => Msg.PickedStep({ id }) })

export interface StepperOptions<M, S extends Step> {
	readonly steps: ReadonlyArray<S>
	/** The id of the step someone is on. Steps before it are complete unless `errors` names them. */
	readonly current: string
	/** Steps with something to fix. */
	readonly errors?: ReadonlyArray<string> | undefined
	/** Steps finished out of order, such as optional ones after the current step. */
	readonly completed?: ReadonlyArray<string> | undefined
	/** `horizontal` for a flow's header, `vertical` for a checklist; `horizontal` by default. */
	readonly orientation?: "horizontal" | "vertical" | undefined
	/** Go back to a step already reached (complete, or with an error). Without it the steps are plain text. */
	readonly onCurrentChange?: ((id: string) => M) | undefined
	/** Vertical only: what the current step shows under its title. */
	readonly content?: ((step: S) => Native.NoTextInput<M>) | undefined
	/** Names the list; "Progress" by default. */
	readonly label?: string | undefined
}

const MARK = 28

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center" },
	column: { gap: 0 },
	line: { flex: 1, height: 2, marginHorizontal: t.space.xs, borderRadius: t.corner.pill, backgroundColor: t.color.line },
	lineV: { width: 2, flex: 1, minHeight: t.space.lg, marginVertical: t.space.xs, borderRadius: t.corner.pill, backgroundColor: t.color.line },
	done: { backgroundColor: t.color.accent },
	mark: { width: MARK, height: MARK, borderRadius: MARK / 2, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
	upcoming: { borderColor: t.color.lineStrong, backgroundColor: t.color.panel },
	current: { borderColor: t.color.accent, borderWidth: 2, backgroundColor: mix(t.color.accent, t.color.panel, 0.1) },
	complete: { borderColor: t.color.accent, backgroundColor: t.color.accent },
	error: { borderColor: t.color.danger, backgroundColor: t.color.danger },
	number: { ...t.type.meta, fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"], color: t.color.muted },
	numberCurrent: { color: t.color.fg },
	pressed: { opacity: t.state.pressed },
	caption: { gap: t.space.xxs, marginTop: t.space.md },
	captionStep: { ...t.type.meta, color: t.color.muted },
	item: { flexDirection: "row", gap: t.space.md },
	rail: { alignItems: "center" },
	body: { flex: 1, minWidth: 0, gap: t.space.xxs, paddingBottom: t.space.lg },
	title: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	muted: { color: t.color.muted },
	titleError: { color: t.color.danger },
	optional: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.faint },
	description: { ...t.type.meta, color: t.color.muted },
	descriptionError: { color: t.color.danger },
	content: { marginTop: t.space.sm },
} as const))

export const Stepper = <M, S extends Step>(h: Native.H<M>, options: StepperOptions<M, S>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const vertical = options.orientation === "vertical"
	const statuses = stepStatus(options.steps, options.current, options.errors, options.completed)
	const total = options.steps.length
	const ink = (status: StepStatus) => (status === "complete" ? theme.color.accentFg : status === "error" ? theme.color.panel : theme.color.fg)

	const marker = (step: S, index: number) => {
		const status = statuses[index]!
		const reachable = options.onCurrentChange !== undefined && (status === "complete" || status === "error")
		return Pressable(h, reachable ? { onPress: options.onCurrentChange!(step.id), props: { ...pressFeedback(s.pressed) } } : {})
			.style({ ...s.mark, ...s[status] })
			.prop("role", reachable ? "button" : undefined)
			.prop("accessible", true)
			.prop("accessibilityLabel", stepWords(step, index, total, status))
			.prop("accessibilityState", status === "current" ? { selected: true } : undefined)
			.children(
				status === "complete" ? Icon(h, "check", { size: 14, color: ink(status) })
					: status === "error" ? h.text.style({ ...s.number, color: ink(status) }).children("!")
					: h.text.style({ ...s.number, ...(status === "current" ? s.numberCurrent : {}) }).children(String(index + 1)),
			)
	}
	const words = (step: S, status: StepStatus) => [
		h.text.key("title").style({ ...s.title, ...(status === "upcoming" ? s.muted : status === "error" ? s.titleError : {}) }).children(
			step.title,
			step.optional === true && h.text.style(s.optional).children(t(h, "stepper.optional")),
		),
		step.description !== undefined && h.text.key("description").style({ ...s.description, ...(status === "error" ? s.descriptionError : {}) }).children(step.description),
	]

	if (vertical) {
		return h.view.style(s.column).prop("role", "list").prop("accessibilityLabel", options.label ?? t(h, "stepper.progress")).children(
			...options.steps.map((step, index) => {
				const status = statuses[index]!
				return h.view.key(step.id).style(s.item).children(
					h.view.style(s.rail).children(marker(step, index), index < total - 1 && h.view.style({ ...s.lineV, ...(status === "complete" ? s.done : {}) })),
					h.view.style(s.body).prop("importantForAccessibility", status === "current" ? "auto" : "no-hide-descendants").prop("accessibilityElementsHidden", status !== "current").children(
						...words(step, status),
						status === "current" && options.content !== undefined && h.view.key("content").style(s.content).children(options.content(step)),
					),
				)
			}),
		)
	}
	const at = Math.max(0, statuses.indexOf("current"))
	const current = options.steps[at]
	return h.view.children(
		h.view.style(s.row).prop("role", "list").prop("accessibilityLabel", options.label ?? t(h, "stepper.progress")).children(
			...options.steps.flatMap((step, index) => [
				h.view.key(step.id).children(marker(step, index)),
				index < total - 1 && h.view.key(`${step.id}:line`).style({ ...s.line, ...(statuses[index] === "complete" ? s.done : {}) }),
			]),
		),
		current !== undefined &&
			h.view.style(s.caption).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
				h.text.style(s.captionStep).children(t(h, "stepper.stepNOfTotal", { n: at + 1, total })),
				...words(current, statuses[at]!),
			),
	)
}
