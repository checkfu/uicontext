import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button, ButtonLabel } from "./Button.ts"
import { Textarea } from "./FormControls.ts"
import { liveRegion, sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { formatNumber } from "./domain/Format.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { feedbackSurveyLabels } from "./locale/en/feedbackSurvey.ts"

const { t } = labels(feedbackSurveyLabels)

// FeedbackSurvey: the one-question survey a product asks in the app: how likely you'd recommend it,
// 0 to 10, or how satisfied you are, 1 to 5. Picking a score opens a follow-up question under it;
// Send hands both to the app, and a thank-you takes their place. It sits in the bottom corner over
// the page, or `inline` in a page or a panel, and Close dismisses it at any step.
//
//   FeedbackSurvey(h, { props: { open: model.survey, scale: "recommend", followUp: "What should we fix first?" },
//     onEmit: { RequestedSubmit: ({ score, comment }) => Msg.AnsweredSurvey({ score, comment }), RequestedDismiss: () => Msg.ClosedSurvey() } })
//
// The app decides when to ask (after a week of use, not on the first visit) and how often.

export const FeedbackScale = /* @__PURE__ */ Schema.Literals(["recommend", "satisfied"])
export type FeedbackScale = typeof FeedbackScale.Type

export const FeedbackSurveyProps = /* @__PURE__ */ Schema.Struct({
	/** whether it shows; the app keeps it */
	open: Schema.Boolean,
	/** 0 to 10, “how likely to recommend”, or 1 to 5, “how satisfied”; `recommend` by default */
	scale: Schema.optional(FeedbackScale),
	/** the question; a plain one for the scale by default */
	question: Schema.optional(Schema.String),
	/** what it asks once there's a score; “What's the main reason for your score?” by default */
	followUp: Schema.optional(Schema.String),
	/** words under the lowest and the highest score */
	lowWord: Schema.optional(Schema.String),
	highWord: Schema.optional(Schema.String),
	/** the answer is on its way: Send waits */
	busy: Schema.optional(Schema.Boolean),
	/** the answer arrived: the thank-you shows */
	sent: Schema.optional(Schema.Boolean),
	/** in the page's flow instead of over its bottom corner */
	inline: Schema.optional(Schema.Boolean),
	/** starts the ids inside it, unique on the page; "feedback" by default */
	id: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type FeedbackSurveyProps = typeof FeedbackSurveyProps.Type

export const FeedbackSurveyEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** send the score and the comment, which may be empty; set `busy`, then `sent` */
	RequestedSubmit: { score: Schema.Number, comment: Schema.String },
	/** closed: set `open` false; `score` is what was picked, if anything, and wasn't sent */
	RequestedDismiss: { score: Schema.NullOr(Schema.Number) },
})

const FeedbackSurveyMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedScore: { score: Schema.Number },
	TypedComment: { text: Schema.String },
	SubmittedAnswer: {},
	ClickedClose: {},
})

/** The scores a scale offers, lowest first. */
export const scoresOf = (scale: FeedbackScale): ReadonlyArray<number> =>
	scale === "recommend" ? Array.from({ length: 11 }, (_, i) => i) : [1, 2, 3, 4, 5]

/** Where a 0–10 score falls: 9 and 10 promote, 7 and 8 are passive, 0 to 6 detract. */
export const npsGroup = (score: number): "promoter" | "passive" | "detractor" => (score >= 9 ? "promoter" : score >= 7 ? "passive" : "detractor")

/** The Net Promoter Score of some 0–10 answers: promoters' share less detractors', −100 to 100; null with none. */
export const netPromoterScore = (scores: ReadonlyArray<number>): number | null => {
	if (scores.length === 0) return null
	const promoters = scores.filter((s) => npsGroup(s) === "promoter").length
	const detractors = scores.filter((s) => npsGroup(s) === "detractor").length
	return Math.round(((promoters - detractors) / scores.length) * 100)
}

const rise = stylex.keyframes({ from: { opacity: 0, transform: `translateY(${motion.shift})` }, to: { opacity: 1, transform: "none" } })

const styles = stylex.create({
	root: {
		boxSizing: "border-box",
		containerType: "inline-size",
		position: "relative",
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr)",
		gap: space.md,
		padding: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		color: color.fg,
		fontSize: font.sm,
	},
	fixed: {
		position: "fixed",
		zIndex: 40,
		insetBlockEnd: { default: space.lg, "@media (max-width: 639px)": space.sm },
		insetInlineEnd: { default: space.lg, "@media (max-width: 639px)": space.sm },
		insetInlineStart: { default: null, "@media (max-width: 639px)": space.sm },
		inlineSize: { default: "min(26rem, calc(100vw - 2 * 16px))", "@media (max-width: 639px)": "auto" },
		boxShadow: elevation.menu,
		animationName: rise,
		animationDuration: motion.enter,
		animationTimingFunction: motion.easeOut,
	},
	// a size container has no width of its own: give it one
	inline: { inlineSize: "min(100%, 32rem)" },
	close: {
		position: "absolute",
		insetBlockStart: space.sm,
		insetInlineEnd: space.sm,
		display: "grid",
		placeItems: "center",
		inlineSize: `calc(${density.control} - 4px)`,
		blockSize: `calc(${density.control} - 4px)`,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	fieldset: { display: "grid", gap: space.sm, minInlineSize: 0, margin: 0, padding: 0, borderWidth: 0 },
	legend: { boxSizing: "border-box", float: "inline-start", inlineSize: "100%", padding: 0, paddingInlineEnd: `calc(${density.control} - ${space.xs})`, marginBlockEnd: space.sm, fontSize: font.base, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	// eleven in a row; two rows on a narrow card, so each stays a finger wide
	scores: { display: "grid", gap: space.xs },
	eleven: { gridTemplateColumns: { default: "repeat(11, minmax(0, 1fr))", "@container (max-width: 22rem)": "repeat(6, minmax(0, 1fr))" } },
	five: { gridTemplateColumns: "repeat(5, minmax(0, 1fr))" },
	score: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":has(:checked)": color.fg },
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":has(:checked)": color.fg },
		color: { default: color.fg, ":has(:checked)": color.panel },
		fontVariantNumeric: "tabular-nums",
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":has(:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active": `scale(${motion.press})` },
	},
	input: { position: "absolute", inset: 0, margin: 0, opacity: 0, cursor: "inherit" },
	question: { display: "block" },
	ends: { display: "flex", justifyContent: "space-between", gap: space.md, color: color.muted, fontSize: font.xs },
	form: { display: "grid", gap: space.sm },
	label: { fontWeight: weight.medium, overflowWrap: "anywhere" },
	actions: { display: "flex", justifyContent: "flex-end" },
	thanks: { margin: 0, paddingInlineEnd: `calc(${density.control} - ${space.xs})`, fontSize: font.base, fontWeight: weight.semibold },
})

const cross = <M>(h: Html.H<M>) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d: "M4.5 4.5l7 7M11.5 4.5l-7 7", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round" }),
	)

/** A one-question survey: a 0–10 or 1–5 score, a follow-up question, and thanks. */
export const FeedbackSurvey = /* @__PURE__ */ Html.component({
	name: "FeedbackSurvey",
	props: FeedbackSurveyProps,
	model: Schema.Struct({ score: Schema.NullOr(Schema.Number), comment: Schema.String }),
	message: FeedbackSurveyMessage,
	events: FeedbackSurveyEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ score: null, comment: "" }),
	update: {
		PickedScore: ($, { score }) => $.evolve({ score }),
		TypedComment: ($, { text }) => $.evolve({ comment: text }),
		SubmittedAnswer: ($) => {
			const score = $.model.score
			if (score === null || $.props.busy === true || $.props.sent === true) return $.model
			return $.emit(FeedbackSurveyEvents.RequestedSubmit({ score, comment: $.model.comment.trim() }))
		},
		ClickedClose: ($) => $.evolve({ score: null, comment: "" }).emit(FeedbackSurveyEvents.RequestedDismiss({ score: $.props.sent === true ? null : $.model.score })),
	},
	view: (h, model) => {
		const props = h.props
		if (!props.open) return h.div.attrs({ hidden: "" })
		const base = props.id ?? "feedback"
		const locale = localeOf(h, props.locale)
		const scale = props.scale ?? "recommend"
		const scores = scoresOf(scale)
		const low = props.lowWord ?? (scale === "recommend" ? t(h, "feedbackSurvey.notLikely") : t(h, "feedbackSurvey.veryUnsatisfied"))
		const high = props.highWord ?? (scale === "recommend" ? t(h, "feedbackSurvey.veryLikely") : t(h, "feedbackSurvey.verySatisfied"))
		const question = props.question ?? (scale === "recommend" ? t(h, "feedbackSurvey.recommend") : t(h, "feedbackSurvey.satisfied"))
		const inline = props.inline === true
		return h.section
			.attrs({ "aria-label": t(h, "feedbackSurvey.feedback"), ...sx(styles.root, inline ? styles.inline : styles.fixed) })
			.on("keydown", ({ key }) => (key === "Escape" && !inline ? FeedbackSurveyMessage.ClickedClose() : undefined))
			.children(
				h.button.attrs({ type: "button", "aria-label": t(h, "feedbackSurvey.close"), ...sx(styles.close) }).on("click", FeedbackSurveyMessage.ClickedClose()).children(cross(h)),
				// the thanks replaces the questions in the same live region, so it's read when it comes
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.thanks) }).children(props.sent === true ? t(h, "feedbackSurvey.thanks") : null),
				props.sent === true
					? null
					: h.form
						.attrs({ novalidate: "", ...sx(styles.form) })
						.on("submit", FeedbackSurveyMessage.SubmittedAnswer(), { preventDefault: true })
						.children(
							h.fieldset.attrs(sx(styles.fieldset)).children(
								// the padding keeps clear of Close, so it's on the legend; the text runs its own way inside
								h.legend.attrs(sx(styles.legend)).children(h.span.attrs({ dir: "auto", ...sx(styles.question) }).children(question)),
								h.div.attrs(sx(styles.scores, scale === "recommend" ? styles.eleven : styles.five)).children(
									scores.map((score, i) =>
										h.label.key(String(score)).attrs(sx(styles.score)).children(
											h.input
												.attrs({
													type: "radio",
													name: `${base}-score`,
													value: String(score),
													// the end scores say what they mean
													"aria-label": i === 0 ? t(h, "feedbackSurvey.scoreWord", { score: formatNumber(score, locale), word: low })
														: i === scores.length - 1 ? t(h, "feedbackSurvey.scoreWord", { score: formatNumber(score, locale), word: high })
														: undefined,
													...sx(styles.input),
												})
												.checked(model.score === score)
												.on("change", FeedbackSurveyMessage.PickedScore({ score })),
											h.span.attrs({ "aria-hidden": i === 0 || i === scores.length - 1 ? "true" : undefined }).children(formatNumber(score, locale)),
										)),
								),
								h.div.attrs({ "aria-hidden": "true", ...sx(styles.ends) }).children(h.span.children(low), h.span.children(high)),
							),
							model.score === null
								? null
								: h.div.key("follow-up").attrs(sx(styles.form)).children(
									h.label.attrs({ for: `${base}-comment`, dir: "auto", ...sx(styles.label) }).children(props.followUp ?? t(h, "feedbackSurvey.why")),
									Textarea(h)
										.attrs({ id: `${base}-comment`, rows: "3", dir: "auto" })
										.value(model.comment)
										.on("input", ({ value }) => FeedbackSurveyMessage.TypedComment({ text: value })),
									h.div.attrs(sx(styles.actions)).children(
										Button(h, { tone: "primary", type: "submit" })
											.attrs({ "aria-disabled": props.busy === true ? "true" : undefined })
											.children(ButtonLabel(h, props.busy === true, t(h, "feedbackSurvey.send"), t(h, "feedbackSurvey.sending"))),
									),
								),
						),
			)
	},
})
