import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { planReviewLabels } from "../locale/en/planReview.ts"
import { answerable, pendingRequest, PlanReviewLogic, PlanReviewMessage, refusalOf } from "../PlanReview.core.ts"
import { Button } from "./Button.ts"
import { TextField } from "./TextField.ts"
import { alpha, themed, themeOf } from "./Theme.ts"

export { PlanReviewEvents, PlanReviewProps } from "../PlanReview.core.ts"

const { t } = labels(planReviewLabels)

// A plan on a phone: the same answers as the browser's (../PlanReview.core.ts). The steps in order,
// then Approve plan and Ask for changes, full width for a thumb; changes open a note with Send.

const styles = themed((t) => ({
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	waiting: { borderColor: alpha(t.color.info, 0.4) },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	title: { ...t.type.control, flex: 1, fontWeight: t.weight.semibold, color: t.color.fg },
	state: { ...t.type.meta, color: t.color.info },
	stateApproved: { color: t.color.success },
	stateRevised: { color: t.color.muted },
	summary: { ...t.type.body, color: t.color.muted },
	step: { flexDirection: "row", gap: t.space.sm },
	number: { ...t.type.body, minWidth: 18, color: t.color.faint, fontVariant: ["tabular-nums"] },
	stepText: { ...t.type.body, flex: 1, color: t.color.fg },
	stepDone: { color: t.color.muted },
	buttons: { gap: t.space.sm },
	row: { flexDirection: "row", gap: t.space.sm },
	grow: { flex: 1 },
	who: { ...t.type.meta, color: t.color.faint },
	refusal: { ...t.type.meta, color: t.color.danger },
} as const))

export const PlanReview = Native.component(PlanReviewLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const pending = pendingRequest(props)
		const refusal = refusalOf(props)
		const open = answerable(props) || pending !== null
		const may = props.can.includes("answer")
		const stateWords = props.state === "approved" ? t(h, "planReview.approved") : props.state === "revised" ? t(h, "planReview.revised") : t(h, "planReview.waiting")
		return h.view.style(props.state === "proposed" ? { ...s.card, ...s.waiting } : s.card).prop("accessibilityLabel", props.label ?? t(h, "planReview.plan")).children(
			h.view.style(s.head).children(
				h.text.style(s.title).prop("role", "heading").children(props.label ?? t(h, "planReview.plan")),
				h.text.style({ ...s.state, ...(props.state === "approved" ? s.stateApproved : props.state === "revised" ? s.stateRevised : {}) }).children(stateWords),
			),
			props.summary !== undefined && props.summary !== "" && h.text.style(s.summary).children(props.summary),
			...props.steps.map((step, i) => h.view.key(`${i}`).style(s.step).prop("accessible", true).prop("accessibilityLabel", `${i + 1}. ${step}`).children(
				h.text.style(s.number).children(`${i + 1}.`),
				h.text.style(props.state === "revised" ? { ...s.stepText, ...s.stepDone } : s.stepText).children(step),
			)),
			props.state === "proposed" && !may && h.text.style(s.who).children(t(h, "planReview.onlyOwner")),
			open && may && (model.revising
				? h.view.style(s.buttons).children(
					TextField(h, {
						key: "note",
						label: t(h, "planReview.note"),
						value: model.note,
						multiline: true,
						placeholder: t(h, "planReview.notePlaceholder"),
						onChange: (text) => PlanReviewMessage.UpdatedNote({ text }),
						testID: "plan-note",
					}),
					h.view.style(s.row).children(
						h.view.style(s.grow).children(Button(h, { label: t(h, "planReview.cancel"), emphasis: "outline", onPress: PlanReviewMessage.ClickedCancelNote() })),
						h.view.style(s.grow).children(Button(h, {
							label: t(h, "planReview.send"),
							tone: "primary",
							busy: pending === "revise",
							busyLabel: t(h, "planReview.sending"),
							disabled: model.note.trim() === "" || (pending !== null && pending !== "revise"),
							onPress: PlanReviewMessage.ClickedSendNote(),
						})),
					),
				)
				: h.view.style(s.buttons).children(
					Button(h, {
						label: t(h, "planReview.approve"),
						tone: "primary",
						busy: pending === "approve",
						busyLabel: t(h, "planReview.approving"),
						disabled: pending !== null && pending !== "approve",
						onPress: PlanReviewMessage.ClickedApprove(),
					}),
					Button(h, { label: t(h, "planReview.revise"), emphasis: "outline", disabled: pending !== null, onPress: PlanReviewMessage.ClickedRevise() }),
				)),
			refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
		)
	},
})
