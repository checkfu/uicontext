import { Component } from "effect/ui"
import { Html, HtmlCommand, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { Kbd, KeyHint } from "./Kbd.ts"
import { liveRegion, sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels } from "./Locale.ts"
import { planReviewLabels } from "./locale/en/planReview.ts"
import { answerable, pendingRequest, PlanReviewLogic, PlanReviewMessage, type PlanReviewModel, type PlanReviewProps, refusalOf } from "./PlanReview.core.ts"

export { PlanReviewEvents, PlanReviewLogic, PlanReviewProps, PlanState } from "./PlanReview.core.ts"

const { t } = labels(planReviewLabels)

// Plan Review: an agent's plan, step by step, waiting for the person before it acts. Approve plan
// starts the agent; Ask for changes opens a note (Mod+Enter sends it, Escape closes it) and the agent
// writes a new plan. Once answered, the card says how, and stays as a record in the conversation.
//
//   PlanReview(h, { key: plan.id, props: { id: plan.id, steps: plan.steps, state: plan.state, can: ["answer"], outcome },
//     onEmit: { RequestedApprove: ..., RequestedRevise: ({ note }) => ... } })

const PlanReviewAgent = Agent.contract({
	component: "PlanReview",
	message: PlanReviewMessage,
	id: (props: PlanReviewProps) => props.agentId ?? `plan:${props.id}`,
	label: (_model: PlanReviewModel, props) => props.label ?? "Plan",
	snapshot: {
		schema: Schema.Struct({ state: Schema.String, steps: Schema.Array(Schema.String) }),
		from: (_model, props) => ({ state: props.state, steps: [...props.steps] }),
	},
	actions: {
		ClickedApprove: {
			description: "Approve the plan, so the agent starts on it",
			consequential: true,
			enabled: (_m, props) => answerable(props),
			target: (_m, props) => ({ plan: props.id }),
		},
	},
})

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		minWidth: 0,
		padding: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
	},
	waiting: { borderColor: tint.infoEdge },
	head: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	state: { marginInlineStart: "auto", paddingInline: space.sm, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.medium, whiteSpace: "nowrap" },
	stateWaiting: { backgroundColor: tint.infoSoft, color: color.info },
	stateApproved: { backgroundColor: tint.successSoft, color: color.success },
	stateRevised: { backgroundColor: color.selected, color: color.muted },
	summary: { margin: 0, fontSize: font.sm, color: color.muted },
	steps: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, paddingInlineStart: "1.5em", fontSize: font.sm, color: color.fg, overflowWrap: "anywhere" },
	stepsDone: { color: color.muted },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	note: { display: "flex", flexDirection: "column", gap: space.sm },
	noteLabel: { fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	box: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minBlockSize: 72,
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		resize: "vertical",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	row: { display: "flex", alignItems: "center", gap: space.sm, justifyContent: "flex-end" },
	hint: { display: { default: "inline-flex", "@media (pointer: coarse)": "none" }, alignItems: "center", gap: space.xs, marginInlineEnd: "auto", fontSize: font.xs, color: color.faint },
	who: { margin: 0, fontSize: font.xs, color: color.faint },
	refusal: { margin: 0, fontSize: font.xs, color: color.danger },
	enter: { animationName: stylex.keyframes({ from: { opacity: 0, transform: "translateY(-2px)" }, to: { opacity: 1, transform: "none" } }), animationDuration: motion.fast, animationTimingFunction: motion.easeOut },
})

const NoteBox = /* @__PURE__ */ Html.ref("PlanReview.note", "textarea")
const ReviseButton = /* @__PURE__ */ Html.ref("PlanReview.revise", "button")
const silent = () => Component.noop

export const PlanReview = /* @__PURE__ */ Html.component(PlanReviewLogic).make({
	subscriptions: ($) => [PlanReviewAgent($)],
	// the core decided; the browser moves focus into the note and back to the button that opened it
	update: {
		ClickedRevise: ($) => ($.model.revising ? $.run(HtmlCommand.focus(NoteBox, silent)) : $.model),
		ClickedCancelNote: ($) => $.run(HtmlCommand.focus(ReviseButton, silent)),
	},
	view: (h, model) => {
		const props = h.props
		const pending = pendingRequest(props)
		const refusal = refusalOf(props)
		const open = answerable(props) || pending !== null
		const may = props.can.includes("answer")
		const stateWords = props.state === "approved" ? t(h, "planReview.approved") : props.state === "revised" ? t(h, "planReview.revised") : t(h, "planReview.waiting")
		return h.section.attrs({ "aria-label": props.label ?? t(h, "planReview.plan"), ...sx(styles.card, props.state === "proposed" && styles.waiting) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h3.attrs(sx(styles.title)).children(props.label ?? t(h, "planReview.plan")),
				h.span.attrs(sx(styles.state, props.state === "approved" ? styles.stateApproved : props.state === "revised" ? styles.stateRevised : styles.stateWaiting)).children(stateWords),
			),
			props.summary !== undefined && props.summary !== "" && h.p.attrs(sx(styles.summary)).children(props.summary),
			h.ol.attrs(sx(styles.steps, props.state === "revised" && styles.stepsDone)).children(props.steps.map((step, i) => h.li.key(`${i}`).children(step))),
			props.state === "proposed" && !may && h.p.attrs(sx(styles.who)).children(t(h, "planReview.onlyOwner")),
			open && may && (model.revising
				? h.div.attrs(sx(styles.note, styles.enter)).children(
					h.label.attrs(sx(styles.noteLabel)).children(
						t(h, "planReview.note"),
						h.textarea.ref(NoteBox)
							.attrs({ placeholder: t(h, "planReview.notePlaceholder"), ...sx(styles.box) })
							.value(model.note)
							.on("input", ({ value }) => PlanReviewMessage.UpdatedNote({ text: value }))
							.on("keydown", HtmlKeyboard.shortcuts([
								{ key: "Enter", mod: true, whileTyping: true, message: PlanReviewMessage.ClickedSendNote() },
								{ key: "Escape", whileTyping: true, message: PlanReviewMessage.ClickedCancelNote() },
							]), { preventDefault: true }),
					),
					h.div.attrs(sx(styles.row)).children(
						KeyHint(h).children(h.span.attrs(sx(styles.hint)).children(Kbd(h, "mod+enter", { size: "sm" }), t(h, "planReview.toSend"))),
						h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", PlanReviewMessage.ClickedCancelNote()).children(t(h, "planReview.cancel")),
						h.button.attrs({ type: "button", "aria-disabled": model.note.trim() === "" || pending !== null ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
							.on("click", PlanReviewMessage.ClickedSendNote())
							.children(ButtonLabel(h, pending === "revise", t(h, "planReview.send"), t(h, "planReview.sending"))),
					),
				)
				: h.div.attrs(sx(styles.actions)).children(
					h.button.attrs({ type: "button", "aria-disabled": pending !== null ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
						.on("click", PlanReviewMessage.ClickedApprove())
						.children(ButtonLabel(h, pending === "approve", t(h, "planReview.approve"), t(h, "planReview.approving"))),
					h.button.ref(ReviseButton).attrs({ type: "button", "aria-disabled": pending !== null ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
						.on("click", PlanReviewMessage.ClickedRevise())
						.children(t(h, "planReview.revise")),
				)),
			h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.refusal) }).children(refusal),
		)
	},
})
