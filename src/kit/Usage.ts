import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { field } from "../Controls.ts"
import { sx } from "../Sx.ts"
import type { Style } from "../Sx.ts"
import { color, font, radius, space } from "../tokens.stylex.ts"

// K-USAGE: spend, credits or tasks against a limit, per scope, and what happens at the limit.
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

export const UsageNumbers = Schema.Struct({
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

/** "1,240 of 2,000 tasks this month", or "1,240 tasks this month · no limit". */
export const usageText = (usage: UsageNumbers): string => {
	const period = usage.period === undefined ? "" : ` ${usage.period}`
	return usage.limit === null
		? `${number(usage.used)} ${usage.unit}${period} · no limit`
		: `${number(usage.used)} of ${number(usage.limit)} ${usage.unit}${period}`
}

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0, color: color.fg, fontSize: font.base },
	head: { display: "flex", alignItems: "baseline", gap: space.md, flexWrap: "wrap" },
	label: { margin: 0, fontWeight: 500, flexGrow: 1, letterSpacing: "-0.01em" },
	scope: { color: color.muted, fontWeight: 400 },
	figures: { color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	meter: {
		appearance: "none",
		display: "block",
		width: "100%",
		height: 6,
		borderWidth: 0,
		borderRadius: radius.full,
		backgroundColor: color.hover,
		overflow: "hidden",
		"::-webkit-meter-bar": {
			height: 6,
			borderWidth: 0,
			borderRadius: radius.full,
			backgroundColor: color.hover,
			// the browser draws these with gradients; drop them so the token color shows
			backgroundImage: "none",
		},
		"::-webkit-meter-optimum-value": { backgroundColor: color.accent, backgroundImage: "none", borderRadius: radius.full },
		"::-webkit-meter-suboptimum-value": { backgroundColor: color.warning, backgroundImage: "none", borderRadius: radius.full },
		"::-webkit-meter-even-less-good-value": { backgroundColor: color.danger, backgroundImage: "none", borderRadius: radius.full },
		"::-moz-meter-bar": { backgroundColor: color.accent, borderRadius: radius.full },
	},
	near: { color: color.warning, "::-moz-meter-bar": { backgroundColor: color.warning } },
	full: { color: color.danger, "::-moz-meter-bar": { backgroundColor: color.danger } },
	foot: { display: "flex", flexWrap: "wrap", gap: space.md, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	status: { fontWeight: 500 },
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
							.children(level === "over" && limit !== null ? `${status} by ${number(options.used - limit)}` : status),
					options.held !== undefined &&
						options.held > 0 &&
						h.span.children(`${number(options.held)} ${options.unit} on hold`),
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

export const UsageLimitProps = Schema.Struct({
	/** this editor's id for agents, unique on the page: "spend-limit-workspace" */
	agentId: Schema.optional(Schema.String),
	label: Schema.String,
	scope: Schema.optional(Schema.String),
	used: Schema.Number,
	limit: Schema.NullOr(Schema.Number),
	unit: Schema.String,
	period: Schema.optional(Schema.String),
	held: Schema.optional(Schema.Number),
	warnAt: Schema.optional(Schema.Number),
	resets: Schema.optional(Schema.String),
	atLimit: Schema.optional(Schema.String),
	/** may this person set the limit */
	canEdit: Schema.Boolean,
	/** may the limit be removed (no limit) */
	canClear: Schema.optional(Schema.Boolean),
	/** bounds for a new limit, also given to the native input */
	min: Schema.optional(Schema.Number),
	max: Schema.optional(Schema.Number),
	step: Schema.optional(Schema.Number),
	/** said under the editor: "Changing a limit applies to the next run." */
	note: Schema.optional(Schema.String),
	/** a change was sent and its result hasn't come back */
	pending: Schema.optional(Schema.Boolean),
	/** for people who can't edit: "Request more", and whether a request is already waiting */
	request: Schema.optional(Schema.Struct({ label: Schema.String, sent: Schema.optional(Schema.Boolean) })),
})
export type UsageLimitProps = typeof UsageLimitProps.Type

export const UsageLimitModel = Schema.Struct({
	editing: Schema.Boolean,
	draft: Schema.String,
	error: Schema.NullOr(Schema.String),
})
export type UsageLimitModel = typeof UsageLimitModel.Type

export const UsageLimitMessage = UiSchema.TaggedEnum({
	ClickedEdit: {},
	ClickedCancel: {},
	UpdatedDraft: { value: Schema.String },
	SubmittedLimit: { limit: Schema.Number },
	ClickedClearLimit: {},
	ClickedRequestMore: {},
})

export const UsageLimitEvents = UiSchema.TaggedEnum({
	RequestedLimit: { limit: Schema.Number },
	RequestedClearLimit: {},
	RequestedMore: {},
})

/** Why a new limit isn't allowed, or undefined. */
export const limitProblem = (props: UsageLimitProps, limit: number): string | undefined => {
	if (!Number.isFinite(limit)) {
		return "Enter a number."
	}
	const min = props.min ?? 0
	if (limit < min) {
		return `The limit can't be below ${number(min)}.`
	}
	if (props.max !== undefined && limit > props.max) {
		return `The limit can't be above ${number(props.max)}.`
	}
	if (
		props.step !== undefined &&
		props.step > 0 &&
		Math.abs(limit / props.step - Math.round(limit / props.step)) > 1e-9
	) {
		return `Use a multiple of ${number(props.step)}.`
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
			pending: props.pending === true,
		}),
	},
	actions: {
		SubmittedLimit: {
			description: "Set a new limit, in the meter's unit. Name the current limit as the target.",
			consequential: true,
			target: (_model, props) => ({ limit: props.limit }),
			enabled: (_model, props) => props.canEdit && props.pending !== true,
			check: (_model, props, message: { readonly limit: number }) => limitProblem(props, message.limit),
			settled: (_model, props, message: { readonly limit: number }) => props.limit === message.limit,
		},
		ClickedClearLimit: {
			description: "Remove the limit. Name the current limit as the target.",
			consequential: true,
			target: (_model, props) => ({ limit: props.limit }),
			enabled: (_model, props) =>
				props.canEdit && props.canClear === true && props.limit !== null && props.pending !== true,
			settled: (_model, props) => props.limit === null,
		},
		ClickedRequestMore: {
			description: "Ask an admin for more",
			enabled: (_model, props) => props.request !== undefined && props.request.sent !== true,
		},
	},
})

/** Usage against a limit, with the editor for people who can change it and "request more" for those who can't. */
export const UsageLimit = Html.component({
	name: "UsageLimit",
	props: UsageLimitProps,
	model: UsageLimitModel,
	message: UsageLimitMessage,
	events: UsageLimitEvents,
}).make({
	init: () => ({ editing: false, draft: "", error: null }),
	subscriptions: ($) => [UsageLimitAgent($)],
	update: {
		ClickedEdit: ($) =>
			$.props.canEdit
				? $.evolve({ editing: true, draft: $.props.limit === null ? "" : String($.props.limit), error: null })
				: $.model,
		ClickedCancel: ($) => $.evolve({ editing: false, draft: "", error: null }),
		UpdatedDraft: ($, { value }) => $.evolve({ draft: value, error: null }),
		SubmittedLimit: ($, { limit }) => {
			if (!$.props.canEdit || $.props.pending === true) {
				return $.model
			}
			const problem = limitProblem($.props, limit)
			return problem !== undefined
				? $.evolve({ error: problem })
				: $.evolve({ editing: false, draft: "", error: null }).emit(UsageLimitEvents.RequestedLimit({ limit }))
		},
		ClickedClearLimit: ($) =>
			$.props.canEdit && $.props.canClear === true && $.props.limit !== null && $.props.pending !== true
				? $.evolve({ editing: false, draft: "", error: null }).emit(UsageLimitEvents.RequestedClearLimit())
				: $.model,
		ClickedRequestMore: ($) =>
			$.props.request !== undefined && $.props.request.sent !== true
				? $.emit(UsageLimitEvents.RequestedMore())
				: $.model,
	},
	view: (h, model) => {
		const props = h.props
		const pending = props.pending === true
		const draft = model.draft.trim() === "" ? Number.NaN : Number(model.draft)
		const inputId = `${props.agentId ?? props.label}-limit`.replaceAll(/\s+/g, "-").toLowerCase()
		const errorId = `${inputId}-error`
		return h.div.attrs(sx(styles.root)).children(
			// the props carry every meter option under the same names
			UsageMeter(h, props),
			props.canEdit && model.editing
				? h.form
						.attrs(sx(styles.editor))
						.on("submit", () => UsageLimitMessage.SubmittedLimit({ limit: draft }))
						.children(
							h.label.attrs(sx(field.label)).children(
								`New limit (${props.unit})`,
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
								.children(pending ? "Saving…" : "Save"),
							Button(h, { emphasis: "ghost" }).on("click", UsageLimitMessage.ClickedCancel()).children("Cancel"),
							model.error !== null &&
								h.p.attrs({ id: errorId, role: "alert", ...sx(field.error) }).children(model.error),
							model.error === null &&
								Number.isFinite(draft) &&
								draft < props.used &&
								h.p
									.attrs({ role: "status", ...sx(styles.warn) })
									.children(`${number(props.used)} ${props.unit} are already used, so the new limit applies at once.`),
						)
				: h.div.attrs(sx(styles.row)).children(
						props.canEdit &&
							Button(h, { size: "sm" })
								.disabled(pending)
								.on("click", UsageLimitMessage.ClickedEdit())
								.children(props.limit === null ? "Set a limit" : "Change limit"),
						props.canEdit &&
							props.canClear === true &&
							props.limit !== null &&
							Button(h, { size: "sm", emphasis: "ghost" })
								.disabled(pending)
								.on("click", UsageLimitMessage.ClickedClearLimit())
								.children("Remove limit"),
						props.request !== undefined &&
							Button(h, { size: "sm", tone: "primary", emphasis: "soft" })
								.disabled(props.request.sent === true)
								.on("click", UsageLimitMessage.ClickedRequestMore())
								.children(props.request.sent === true ? "Request sent" : props.request.label),
						pending && h.span.attrs({ role: "status", ...sx(styles.note) }).children("Saving…"),
					),
			props.note !== undefined && h.p.attrs(sx(styles.note)).children(props.note),
		)
	},
})
