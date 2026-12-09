import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { allows, Can } from "./domain/Permission.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { sx, liveRegion } from "./Sx.ts"
import type { Style } from "./Sx.ts"
import { color, corner, font, space, weight } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { usageLabels } from "./locale/en/usage.ts"

const { t } = labels(usageLabels)

// Usage: spend, credits or tasks against a limit, per scope, and what happens at the limit.
//
// - `UsageMeter`: a view over a native <meter>: "1,240 of 2,000 tasks this month", near and at the
//   limit marked, what happens at the limit said plainly.
// - `UsageLimit`: the meter with a limit editor (set, remove) and "request more", for admins and
//   for people who can only ask.
//
// Numbers are plain data: { used, limit, unit, period }. A limit of null means no limit. The app
// formats dates ("Resets Dec 1"), since it knows the person's time zone.

/** Where usage stands against its limit. */
export type UsageLevel = "unlimited" | "under" | "near" | "at" | "over"

export const UsageNumbers = /* @__PURE__ */ Schema.Struct({
	used: Schema.Number,
	/** null: no limit */
	limit: Schema.NullOr(Schema.Number),
	/** plural noun: "tasks", "credits", "USD" */
	unit: Schema.String,
	/** "this month", "this week", "this session" */
	period: Schema.optional(Schema.String),
	/** reserved by work in flight, not yet settled: "120 on hold" */
	held: Schema.optional(Schema.Number),
	/** the fraction of the limit that counts as near it; 0.8 by default */
	warnAt: Schema.optional(Schema.Number),
	/** money, as an ISO code ("USD"): amounts read "$12.40 of $20.00" and the unit is left out */
	currency: Schema.optional(Schema.String),
})
export type UsageNumbers = typeof UsageNumbers.Type

export const usageLevel = (usage: {
	readonly used: number
	readonly limit: number | null
	readonly warnAt?: number | undefined
}): UsageLevel => {
	if (usage.limit === null) {
		return "unlimited"
	}
	if (usage.used > usage.limit) {
		return "over"
	}
	if (usage.used >= usage.limit) {
		return "at"
	}
	return usage.used >= usage.limit * (usage.warnAt ?? 0.8) ? "near" : "under"
}

const number = (n: number) => new Intl.NumberFormat().format(n)

/** An amount in the meter's terms: "1,240", or "$12.40" for money. */
const amount = (usage: { readonly currency?: string | undefined }, n: number) =>
	usage.currency === undefined ? number(n) : new Intl.NumberFormat(undefined, { style: "currency", currency: usage.currency }).format(n)

/** The unit after an amount: none for money, whose symbol already says it. */
const unitOf = (usage: { readonly unit: string; readonly currency?: string | undefined }) => (usage.currency === undefined ? ` ${usage.unit}` : "")

/** A sentence with an amount and its unit, without the gap an empty unit leaves. */
const tidy = (text: string) => text.replace(/ {2,}/gu, " ")

/** "1,240 of 2,000 tasks this month", "$12.40 of $20.00 this month", or "1,240 tasks this month · no limit". */
export const usageText = (usage: UsageNumbers): string => {
	const period = usage.period === undefined ? "" : ` ${usage.period}`
	return usage.limit === null
		? `${amount(usage, usage.used)}${unitOf(usage)}${period} · no limit`
		: `${amount(usage, usage.used)} of ${amount(usage, usage.limit)}${unitOf(usage)}${period}`
}

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0, color: color.fg, fontSize: font.base },
	head: { display: "flex", alignItems: "baseline", gap: space.md, flexWrap: "wrap" },
	label: { margin: 0, fontWeight: weight.medium, flexGrow: 1, letterSpacing: "-0.01em" },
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
	consequence: { margin: 0, fontSize: font.sm, lineHeight: 1.5, color: color.muted },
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
	readonly style?: Style
}

const statusText: Record<UsageLevel, string | null> = {
	unlimited: null,
	under: null,
	near: "Near the limit",
	at: "At the limit",
	over: "Over the limit",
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

export const UsageLimitProps = /* @__PURE__ */ Schema.Struct({
	/** this editor's id for agents, unique on the page: "spend-limit-workspace" */
	agentId: Schema.optional(Schema.String),
	/** what is counted: "Tasks", "Monthly spend" */
	label: Schema.String,
	/** whose usage, when there are several: "#design", "Workspace" */
	scope: Schema.optional(Schema.String),
	/** how much is used so far */
	used: Schema.Number,
	/** the limit; null for no limit */
	limit: Schema.NullOr(Schema.Number),
	/** plural noun: "tasks", "credits", "USD" */
	unit: Schema.String,
	/** "this month", "this week", "this session" */
	period: Schema.optional(Schema.String),
	/** reserved by work in flight, not yet settled: "120 on hold" */
	held: Schema.optional(Schema.Number),
	/** the fraction of the limit that counts as near it; 0.8 by default */
	warnAt: Schema.optional(Schema.Number),
	/** money, as an ISO code ("USD"): amounts read "$12.40 of $20.00" and the unit is left out */
	currency: Schema.optional(Schema.String),
	/** when it resets, formatted by the app: "Resets Dec 1" */
	resets: Schema.optional(Schema.String),
	/** what happens at the limit: "New runs pause until the 1st. Running work finishes." */
	atLimit: Schema.optional(Schema.String),
	/** what this person may do: "edit" sets the limit, "clear" removes it (no limit) */
	can: Can(["edit", "clear"]),
	/** bounds for a new limit, also given to the native input */
	min: Schema.optional(Schema.Number),
	/** the largest limit allowed */
	max: Schema.optional(Schema.Number),
	/** the step a new limit moves in */
	step: Schema.optional(Schema.Number),
	/** said under the editor: "Changing a limit applies to the next run." */
	note: Schema.optional(Schema.String),
	/**
	 * the app's answer to the last change: "limit" for `RequestedLimit`, "clear" for
	 * `RequestedClearLimit`. Pending shows "Saving…"; a refusal shows its reason.
	 */
	outcome: Schema.optional(Outcome),
	/** for people who can't edit: "Request more", and whether a request is already waiting */
	request: Schema.optional(Schema.Struct({ label: Schema.String, sent: Schema.optional(Schema.Boolean) })),
})
export type UsageLimitProps = typeof UsageLimitProps.Type

const canEdit = (props: UsageLimitProps) => allows(props.can, "edit")
const canClear = (props: UsageLimitProps) => canEdit(props) && allows(props.can, "clear")
const isPending = (props: UsageLimitProps) => pendingOf(props.outcome) !== null

export const UsageLimitModel = /* @__PURE__ */ Schema.Struct({
	editing: Schema.Boolean,
	draft: Schema.String,
	error: Schema.NullOr(Schema.String),
})
export type UsageLimitModel = typeof UsageLimitModel.Type

export const UsageLimitMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedEdit: {},
	ClickedCancel: {},
	UpdatedDraft: { value: Schema.String },
	SubmittedLimit: { limit: Schema.Number },
	ClickedClearLimit: {},
	ClickedRequestMore: {},
})

export const UsageLimitEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** set this new limit */
	RequestedLimit: { limit: Schema.Number },
	/** remove the limit */
	RequestedClearLimit: {},
	/** ask an admin for more: the `request` button was pressed */
	RequestedMore: {},
})

/** Why a new limit isn't allowed, or undefined. */
export const limitProblem = (props: UsageLimitProps, limit: number): string | undefined => {
	if (!Number.isFinite(limit)) {
		return "Enter a number."
	}
	const min = props.min ?? 0
	if (limit < min) {
		return `The limit can't be below ${amount(props, min)}.`
	}
	if (props.max !== undefined && limit > props.max) {
		return `The limit can't be above ${amount(props, props.max)}.`
	}
	if (
		props.step !== undefined &&
		props.step > 0 &&
		Math.abs(limit / props.step - Math.round(limit / props.step)) > 1e-9
	) {
		return `Use a multiple of ${amount(props, props.step)}.`
	}
	return undefined
}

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
export const UsageLimit = /* @__PURE__ */ Html.component({
	name: "UsageLimit",
	props: UsageLimitProps,
	model: UsageLimitModel,
	message: UsageLimitMessage,
	events: UsageLimitEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ editing: false, draft: "", error: null }),
	subscriptions: ($) => [UsageLimitAgent($)],
	update: {
		ClickedEdit: ($) =>
			canEdit($.props)
				? $.evolve({ editing: true, draft: $.props.limit === null ? "" : String($.props.limit), error: null })
				: $.model,
		ClickedCancel: ($) => $.evolve({ editing: false, draft: "", error: null }),
		UpdatedDraft: ($, { value }) => $.evolve({ draft: value, error: null }),
		SubmittedLimit: ($, { limit }) => {
			if (!canEdit($.props) || isPending($.props)) {
				return $.model
			}
			const problem = limitProblem($.props, limit)
			return problem !== undefined
				? $.evolve({ error: problem })
				: $.evolve({ editing: false, draft: "", error: null }).emit(UsageLimitEvents.RequestedLimit({ limit }))
		},
		ClickedClearLimit: ($) =>
			canClear($.props) && $.props.limit !== null && !isPending($.props)
				? $.evolve({ editing: false, draft: "", error: null }).emit(UsageLimitEvents.RequestedClearLimit())
				: $.model,
		ClickedRequestMore: ($) =>
			$.props.request !== undefined && $.props.request.sent !== true
				? $.emit(UsageLimitEvents.RequestedMore())
				: $.model,
	},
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
