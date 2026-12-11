import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { refusalOf } from "./domain/Outcome.ts"
import { amount, canClear, canEdit, isPending, limitProblem, statusText, tidy, usageLevel, UsageLimitLogic, UsageLimitMessage, type UsageLimitModel, type UsageLimitProps, type UsageNumbers, usageText } from "./Usage.core.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { sx, liveRegion } from "./Sx.ts"
import type { Style } from "./Sx.ts"
import { color, corner, font, leading, space, tracking, weight } from "./tokens.stylex.ts"
import { labels } from "./Locale.ts"
import { usageLabels } from "./locale/en/usage.ts"

const { t } = labels(usageLabels)

// Usage: spend, credits or tasks against a limit, per scope, and what happens at the limit.
//
// - `UsageMeter`: a view over a native <meter>: "1,240 of 2,000 tasks this month", near and at the
//   limit marked, what happens at the limit said plainly.
// - `UsageLimit`: the meter with a limit editor (set, remove) and "request more", for admins and
//   for people who can only ask.
// - Prepaid credits (`creditBalance`, `drawCredits`, `limitPassed`): grants that each end on their
//   own date, drawn soonest-ending first, and the spend limit a run would pass.
//
// Numbers are plain data: { used, limit, unit, period }. A limit of null means no limit. The app
// formats dates ("Resets Dec 1"), since it knows the person's time zone.

export { amount, canClear, canEdit, CreditGrant, creditBalance, drawCredits, isPending, limitPassed, limitProblem, liveGrants, statusText, tidy, unitOf, type UsageLevel, usageLevel, UsageLimitEvents, UsageLimitLogic, UsageLimitMessage, UsageLimitModel, UsageLimitProps, UsageNumbers, usageText } from "./Usage.core.ts"

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0, color: color.fg, fontSize: font.base },
	head: { display: "flex", alignItems: "baseline", gap: space.md, flexWrap: "wrap" },
	label: { margin: 0, fontWeight: weight.medium, flexGrow: 1, letterSpacing: tracking.title },
	scope: { color: color.muted, fontWeight: weight.regular },
	figures: { color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	meter: {
		appearance: "none",
		display: "block",
		width: "100%",
		height: 6,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: color.hover,
		overflow: "hidden",
		"::-webkit-meter-bar": {
			height: 6,
			borderWidth: 0,
			borderRadius: corner.pill,
			backgroundColor: color.hover,
			// the browser draws these with gradients; drop them so the token color shows
			backgroundImage: "none",
		},
		"::-webkit-meter-optimum-value": { backgroundColor: color.accent, backgroundImage: "none", borderRadius: corner.pill },
		"::-webkit-meter-suboptimum-value": { backgroundColor: color.warning, backgroundImage: "none", borderRadius: corner.pill },
		"::-webkit-meter-even-less-good-value": { backgroundColor: color.danger, backgroundImage: "none", borderRadius: corner.pill },
		"::-moz-meter-bar": { backgroundColor: color.accent, borderRadius: corner.pill },
	},
	near: { color: color.warning, "::-moz-meter-bar": { backgroundColor: color.warning } },
	full: { color: color.danger, "::-moz-meter-bar": { backgroundColor: color.danger } },
	foot: { display: "flex", flexWrap: "wrap", gap: space.md, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	status: { fontWeight: weight.medium },
	statusNear: { color: color.warning },
	statusAt: { color: color.danger },
	consequence: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	consequenceAt: { color: color.fg },
	editor: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.md, marginTop: space.sm },
	input: { width: 140 },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, marginTop: space.xs },
	note: { margin: 0, fontSize: font.sm, color: color.faint },
	warn: { margin: 0, fontSize: font.sm, color: color.warning },
})

export interface UsageMeterOptions extends UsageNumbers {
	/** what is counted: "Tasks", "Monthly spend" */
	readonly label: string
	/** whose usage, when there are several: "#design", "Workspace" */
	readonly scope?: string | undefined
	/** when it resets, formatted by the app: "Resets Dec 1" */
	readonly resets?: string | undefined
	/** what happens at the limit: "New runs pause until the 1st. Running work finishes." */
	readonly atLimit?: string | undefined
	/** extra StyleX styles for the meter's box */
	readonly style?: Style | undefined
}


/** Usage against a limit, as a native <meter> with the figures and what happens at the limit. */
export const UsageMeter = <M>(h: Html.H<M>, options: UsageMeterOptions) => {
	const level = usageLevel(options)
	const limit = options.limit
	const status = statusText[level]
	const atOrOver = level === "at" || level === "over"
	return h.div.attrs(sx(styles.root, options.style)).children(
		h.div
			.attrs(sx(styles.head))
			.children(
				h.p
					.attrs(sx(styles.label))
					.children(
						options.label,
						options.scope !== undefined && h.span.attrs(sx(styles.scope)).children(` · ${options.scope}`),
					),
				h.span.attrs(sx(styles.figures)).children(usageText(options)),
			),
		limit !== null &&
			h.meter
				.attrs({
					min: "0",
					max: String(Math.max(limit, 0)),
					value: String(Math.min(Math.max(options.used, 0), Math.max(limit, 0))),
					low: String(limit * (options.warnAt ?? 0.8)),
					high: String(limit * 0.999),
					optimum: "0",
					"aria-label": `${options.label}${options.scope === undefined ? "" : `, ${options.scope}`}`,
					"aria-valuetext": usageText(options),
					...sx(styles.meter, level === "near" && styles.near, atOrOver && styles.full),
				})
				.children(usageText(options)),
		(status !== null || options.held !== undefined || options.resets !== undefined) &&
			h.div
				.attrs(sx(styles.foot))
				.children(
					status !== null &&
						h.span
							.attrs(sx(styles.status, level === "near" ? styles.statusNear : styles.statusAt))
							.children(level === "over" && limit !== null ? t(h, "usage.statusByNumber", { status, number: amount(options, options.used - limit) }) : status),
					options.held !== undefined &&
						options.held > 0 &&
						h.span.children(tidy(t(h, "usage.numberUnitOnHold", { number: amount(options, options.held), unit: options.currency === undefined ? options.unit : "" }))),
					options.resets !== undefined && h.span.children(options.resets),
				),
		options.atLimit !== undefined &&
			limit !== null &&
			h.p.attrs(sx(styles.consequence, atOrOver && styles.consequenceAt)).children(options.atLimit),
	)
}

// ---------------------------------------------------------------------------
// UsageLimit: the meter, and a limit editor
// ---------------------------------------------------------------------------


/** Agents read usage and the limit; setting or removing a limit is consequential and names the current limit. */
const UsageLimitAgent = Agent.contract({
	component: "UsageLimit",
	message: UsageLimitMessage,
	id: (props: UsageLimitProps) => props.agentId ?? `usage:${props.label}`,
	label: (_model: UsageLimitModel, props) =>
		props.scope === undefined ? props.label : `${props.label}, ${props.scope}`,
	snapshot: {
		schema: Schema.Struct({
			used: Schema.Number,
			limit: Schema.NullOr(Schema.Number),
			unit: Schema.String,
			period: Schema.NullOr(Schema.String),
			level: Schema.String,
			held: Schema.NullOr(Schema.Number),
			resets: Schema.NullOr(Schema.String),
			atLimit: Schema.NullOr(Schema.String),
			pending: Schema.Boolean,
		}),
		from: (_model: UsageLimitModel, props) => ({
			used: props.used,
			limit: props.limit,
			unit: props.unit,
			period: props.period ?? null,
			level: usageLevel(props),
			held: props.held ?? null,
			resets: props.resets ?? null,
			atLimit: props.atLimit ?? null,
			pending: isPending(props),
		}),
	},
	actions: {
		SubmittedLimit: {
			description: "Set a new limit, in the meter's unit. Name the current limit as the target.",
			consequential: true,
			target: (_model, props) => ({ limit: props.limit }),
			enabled: (_model, props) => canEdit(props) && !isPending(props),
			check: (_model, props, message: { readonly limit: number }) => limitProblem(props, message.limit),
			settled: (_model, props, message: { readonly limit: number }) => props.limit === message.limit,
		},
		ClickedClearLimit: {
			description: "Remove the limit. Name the current limit as the target.",
			consequential: true,
			target: (_model, props) => ({ limit: props.limit }),
			enabled: (_model, props) =>
				canClear(props) && props.limit !== null && !isPending(props),
			settled: (_model, props) => props.limit === null,
		},
		ClickedRequestMore: {
			description: "Ask an admin for more",
			enabled: (_model, props) => props.request !== undefined && props.request.sent !== true,
		},
	},
})

/** Usage against a limit, with the editor for people who can change it and "request more" for those who can't. */
export const UsageLimit = /* @__PURE__ */ Html.component(UsageLimitLogic).make({
	subscriptions: ($) => [UsageLimitAgent($)],
	view: (h, model) => {
		const props = h.props
		const pending = isPending(props)
		const refusal = refusalOf(props.outcome)
		const draft = model.draft.trim() === "" ? Number.NaN : Number(model.draft)
		const inputId = `${props.agentId ?? props.label}-limit`.replaceAll(/\s+/g, "-").toLowerCase()
		const errorId = `${inputId}-error`
		return h.div.attrs(sx(styles.root)).children(
			// the props carry every meter option under the same names
			UsageMeter(h, props),
			canEdit(props) && model.editing
				? h.form
						.attrs(sx(styles.editor))
						.on("submit", () => UsageLimitMessage.SubmittedLimit({ limit: draft }))
						.children(
							h.label.attrs(sx(field.label)).children(
								t(h, "usage.newLimitUnit", { unit: props.unit }),
								h.input
									.attrs({
										id: inputId,
										name: "limit",
										type: "number",
										inputmode: "decimal",
										required: "",
										min: String(props.min ?? 0),
										max: props.max === undefined ? undefined : String(props.max),
										step: props.step === undefined ? "any" : String(props.step),
										"aria-invalid": model.error === null ? undefined : "true",
										"aria-describedby": model.error === null ? undefined : errorId,
										...sx(field.input, styles.input),
									})
									.value(model.draft)
									.on("input", ({ value }) => UsageLimitMessage.UpdatedDraft({ value })),
							),
							Button(h, { tone: "primary", type: "submit" })
								.disabled(pending)
								.children(ButtonLabel(h, pending, t(h, "usage.save"), t(h, "usage.saving"))),
							Button(h, { emphasis: "ghost" }).on("click", UsageLimitMessage.ClickedCancel()).children(t(h, "usage.cancel")),
							model.error !== null &&
								h.p.attrs({ id: errorId, role: "alert", ...sx(field.error) }).children(model.error),
							h.p
									.attrs({ role: "status", ...sx(liveRegion.quiet, styles.warn) })
									.children((model.error === null &&
								Number.isFinite(draft) &&
								draft < props.used) ? tidy(t(h, "usage.numberUnitAreAlready", { number: amount(props, props.used), unit: props.currency === undefined ? props.unit : "" })) : null),
						)
				: h.div.attrs(sx(styles.row)).children(
						canEdit(props) &&
							Button(h, { size: "sm" })
								.disabled(pending)
								.on("click", UsageLimitMessage.ClickedEdit())
								.children(props.limit === null ? t(h, "usage.setALimit") : t(h, "usage.changeLimit")),
						canClear(props) &&
							props.limit !== null &&
							Button(h, { size: "sm", emphasis: "ghost" })
								.disabled(pending)
								.on("click", UsageLimitMessage.ClickedClearLimit())
								.children(t(h, "usage.removeLimit")),
						props.request !== undefined &&
							Button(h, { size: "sm", tone: "primary", emphasis: "soft" })
								.disabled(props.request.sent === true)
								.on("click", UsageLimitMessage.ClickedRequestMore())
								.children(props.request.sent === true ? t(h, "usage.requestSent") : props.request.label),
						h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(pending ? t(h, "usage.saving") : null),
					),
			refusal !== null && h.p.attrs({ role: "alert", ...sx(field.error) }).children(refusal),
			props.note !== undefined && h.p.attrs(sx(styles.note)).children(props.note),
		)
	},
})
