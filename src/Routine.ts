import { type Component, Subscription, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, space, stroke } from "./tokens.stylex.ts"
import type { Tone } from "./variants.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { RunStatus } from "./domain/Run.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { EmptyState } from "./States.ts"
import { SkeletonList } from "./Skeleton.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { formatDateTime } from "./domain/Time.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Callout } from "./Callout.ts"
import { labels, localeSource, timeZoneOf, withLocale } from "./Locale.ts"
import { routineLabels } from "./locale/en/routine.ts"

const { t } = labels(routineLabels)

// Routines: one routine (a schedule or a trigger that starts an agent or automation). Its trigger
// in plain words with the parsed result, the time zone, the next run in the person's time zone,
// pause and resume, test, the last few results, and a schedule editor whose preview the app
// computes. A routine proposed by an agent waits for approve or decline.
//
// The app owns the routine: every change is an event it maps to a command, and its answer comes back
// through props as an `outcome` whose request is the action ("pause", "test"): pending while it's in
// flight, refused with the reason.

export const RoutineState = Schema.Literals(["active", "paused", "ended", "proposed", "draft"])
export type RoutineState = typeof RoutineState.Type

export const RoutineTrigger = Schema.Struct({
	kind: Schema.Literals(["schedule", "event", "webhook", "manual"]),
	/** in plain words: "Every weekday at 9am", "When an issue enters Triage" */
	text: Schema.String,
	/** what the words were parsed into, shown beside them: "Mon–Fri 09:00", "0 9 * * 1-5" */
	parsed: Schema.optional(Schema.String),
})

export const RoutineResult = Schema.Struct({
	id: Schema.String,
	/** ISO 8601 */
	at: Schema.String,
	status: RunStatus,
	/** why it failed or was skipped */
	reason: Schema.optional(Schema.String),
	/** the run, task or turn it opened */
	href: Schema.optional(Schema.String),
})

/** The app's reading of a schedule the person is typing, for the editor's preview. */
export const SchedulePreview = Schema.Struct({
	/** The exact text from RequestedPreview. */
	text: Schema.String,
	/** Echo RequestedPreview.request when requirePreview is enabled. */
	request: Schema.optional(Schema.String),
	parsed: Schema.optional(Schema.String),
	/** the next few runs, ISO 8601 */
	nextRuns: Schema.Array(Schema.String),
	/** why it can't be saved: "Routines can run at most every hour." */
	error: Schema.optional(Schema.String),
})
export type SchedulePreview = typeof SchedulePreview.Type

export const RoutineAction = Schema.Literals(["pause", "resume", "test", "reschedule", "delete", "approve", "decline"])
export type RoutineAction = typeof RoutineAction.Type

export const RoutineCardProps = Schema.Struct({
	/** the routine's id, sent back with every request */
	id: Schema.String,
	/** what the routine does: "Summarize new support tickets" */
	title: Schema.String,
	/** what starts it: a schedule, an event or a webhook */
	trigger: RoutineTrigger,
	/** whether it's active, paused, proposed or ended */
	state: RoutineState,
	/** the product's word for the state: "On", "Turned off" */
	stateLabel: Schema.optional(Schema.String),
	/** why it's paused: "Paused after 3 failures in a row" */
	pausedReason: Schema.optional(Schema.String),
	/** ISO 8601, or null when nothing is scheduled */
	nextRun: Schema.optional(Schema.NullOr(Schema.String)),
	/** the person's time zone (IANA), for every time shown */
	timeZone: Schema.String,
	/** the locale dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/** Include the year in next-run, schedule preview, and history timestamps. */
	showYear: Schema.optional(Schema.Boolean),
	/** the time zones the editor offers; defaults to every zone the runtime knows */
	timeZones: Schema.optional(Schema.Array(Schema.String)),
	/** the most recent runs, newest first, shown as a row of results */
	lastResults: Schema.optional(Schema.Array(RoutineResult)),
	/** a webhook trigger's address and key, shown once */
	webhook: Schema.optional(Schema.Struct({ url: Schema.String, secret: Schema.optional(Schema.Redacted(Schema.String)) })),
	/** what this person may do here; anything absent is hidden */
	can: Schema.Array(RoutineAction),
	/** labels the product uses: { test: "Run now", delete: "End routine" } */
	labels: Schema.optional(
		Schema.Struct({ test: Schema.optional(Schema.String), delete: Schema.optional(Schema.String) }),
	),
	/** why this person can't change it: "Only the owner changes this routine" */
	readOnly: Schema.optional(Schema.String),
	/** the app's answer to the last request; its request is the action ("pause", "reschedule") */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the app's reading of the schedule being typed: its next runs, or why it can't be saved */
	preview: Schema.optional(SchedulePreview),
	/** Require a successful preview tied to the current request before Save. */
	requirePreview: Schema.optional(Schema.Boolean),
	/** this card's id for agents; defaults to routine:<id> */
	agentId: Schema.optional(Schema.String),
})
export type RoutineCardProps = typeof RoutineCardProps.Type

const RoutineCardModel = Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	previewRequest: Schema.NullOr(Schema.String),
	previewResult: Schema.NullOr(SchedulePreview),
	editing: Schema.Boolean,
	draft: Schema.String,
	zone: Schema.String,
	confirming: Schema.Boolean,
})
type RoutineCardModel = typeof RoutineCardModel.Type

const RoutineCardMessage = UiSchema.TaggedEnum({
	ClickedPause: {},
	ClickedResume: {},
	ClickedTest: {},
	ClickedApprove: {},
	ClickedDecline: {},
	ClickedEditSchedule: {},
	UpdatedSchedule: { text: Schema.String },
	PickedTimeZone: { timeZone: Schema.String },
	RefreshPreview: {},
	ReceivedPreview: { preview: SchedulePreview },
	SubmittedSchedule: {},
	ClickedCancelEdit: {},
	ClickedDelete: {},
	ClickedCancelDelete: {},
	ConfirmedDelete: {},
})

export const RoutineCardEvents = UiSchema.TaggedEnum({
	/** stop the routine from starting until it's resumed */
	RequestedPause: { id: Schema.String },
	/** start the paused routine again */
	RequestedResume: { id: Schema.String },
	/** run the routine once now */
	RequestedTest: { id: Schema.String },
	/** turn on a routine an agent proposed */
	RequestedApprove: { id: Schema.String },
	/** turn down a routine an agent proposed */
	RequestedDecline: { id: Schema.String },
	/** the person is typing a schedule: answer with `preview` */
	RequestedPreview: { id: Schema.String, text: Schema.String, timeZone: Schema.String, request: Schema.optionalKey(Schema.String) },
	/** save the schedule the person typed, in the time zone they chose */
	RequestedReschedule: { id: Schema.String, text: Schema.String, timeZone: Schema.String },
	/** end the routine for good, after the person confirmed */
	RequestedDelete: { id: Schema.String },
})

const can = (props: RoutineCardProps, action: RoutineAction) =>
	props.readOnly === undefined && props.can.includes(action) && pendingOf(props.outcome) === null

const canPause = (p: RoutineCardProps) => can(p, "pause") && p.state === "active"
const canResume = (p: RoutineCardProps) => can(p, "resume") && p.state === "paused"
const canTest = (p: RoutineCardProps) => can(p, "test") && p.state !== "ended"
const canAnswer = (p: RoutineCardProps, action: "approve" | "decline") => can(p, action) && p.state === "proposed"
const canReschedule = (p: RoutineCardProps) =>
	can(p, "reschedule") && p.trigger.kind === "schedule" && p.state !== "ended"

const clearPreview = { previewRequest: null, previewResult: null }

// Keep the accepted result when the app publishes an older reply.
const previewFor = (props: RoutineCardProps, model: RoutineCardModel) =>
	props.requirePreview === true
		? (model.previewResult ?? undefined)
		: props.preview?.text === model.draft
			? props.preview
			: undefined

const canSubmit = (model: RoutineCardModel, props: RoutineCardProps) => {
	const preview = previewFor(props, model)
	return (
		model.editing &&
		canReschedule(props) &&
		model.draft.trim() !== "" &&
		(props.requirePreview !== true || preview !== undefined) &&
		preview?.error === undefined
	)
}

const matchesPreviewRequest = (model: RoutineCardModel, preview: SchedulePreview) =>
	model.editing && model.previewRequest !== null && model.previewResult === null &&
		preview.request === model.previewRequest && preview.text === model.draft

const needsPreviewRequest = (model: RoutineCardModel, props: RoutineCardProps) =>
	props.requirePreview === true && model.editing && model.previewRequest === null &&
	model.draft.trim() !== "" && canReschedule(props)

const editSchedule = ($: Component.Update<
	RoutineCardModel, typeof RoutineCardMessage.Type, typeof RoutineCardEvents.Type, RoutineCardProps
>, draft: string, zone: string) => {
	const edit = { editing: true, draft, zone, ...clearPreview }
	const event = { id: $.props.id, text: draft, timeZone: zone }
	if ($.props.requirePreview !== true) return $.evolve(edit).emit(RoutineCardEvents.RequestedPreview(event))
	if (draft.trim() === "" || !canReschedule($.props)) return $.evolve(edit)
	const request = `${$.model.nonce}.${$.model.seq}`
	return $.evolve({ ...edit, previewRequest: request, seq: $.model.seq + 1 }).emit(
		RoutineCardEvents.RequestedPreview({ ...event, request }),
	)
}

const zonesOf = (props: RoutineCardProps): ReadonlyArray<string> => {
	const zones =
		props.timeZones ?? (typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [])
	return zones.includes(props.timeZone) ? zones : [props.timeZone, ...zones]
}

/** Agents read the routine and its schedule, pause, resume, test, reschedule, and delete it with a person's confirmation. */
const RoutineCardAgent = Agent.contract({
	component: "RoutineCard",
	message: RoutineCardMessage,
	id: (props: RoutineCardProps) => props.agentId ?? `routine:${props.id}`,
	label: (_model: RoutineCardModel, props) => `Routine: ${props.title}`,
	snapshot: {
		schema: Schema.Struct({
			title: Schema.String,
			state: Schema.String,
			trigger: Schema.String,
			nextRun: Schema.NullOr(Schema.String),
			timeZone: Schema.String,
			editing: Schema.NullOr(
				Schema.Struct({ draft: Schema.String, zone: Schema.String, preview: Schema.NullOr(Schema.String) }),
			),
			outcome: Schema.NullOr(Outcome),
		}),
		from: (model, props) => {
			const preview = previewFor(props, model)
			return {
				title: props.title,
				state: props.state,
				trigger:
					props.trigger.parsed === undefined ? props.trigger.text : `${props.trigger.text} (${props.trigger.parsed})`,
				nextRun: props.nextRun ?? null,
				timeZone: props.timeZone,
				editing: model.editing
					? {
							draft: model.draft,
							zone: model.zone,
							preview: preview === undefined ? null : (preview.error ?? preview.parsed ?? preview.nextRuns.join(", ")),
						}
					: null,
				outcome: props.outcome ?? null,
			}
		},
	},
	actions: {
		ClickedPause: { description: "Pause the routine", enabled: (_m, p) => canPause(p) },
		ClickedResume: { description: "Resume the paused routine", enabled: (_m, p) => canResume(p) },
		ClickedTest: { description: "Run the routine once now, as a test", enabled: (_m, p) => canTest(p) },
		ClickedApprove: {
			description: "Approve the routine an agent proposed",
			enabled: (_m, p) => canAnswer(p, "approve"),
		},
		ClickedDecline: {
			description: "Decline the routine an agent proposed",
			enabled: (_m, p) => canAnswer(p, "decline"),
		},
		ClickedEditSchedule: {
			description: "Open the schedule editor",
			enabled: (m, p) => !m.editing && canReschedule(p),
		},
		UpdatedSchedule: {
			description: "Type the schedule in plain words, as a person would: 'every weekday at 9am'",
			enabled: (m) => m.editing,
		},
		PickedTimeZone: {
			description: "Choose the schedule's IANA time zone",
			enabled: (m) => m.editing,
			check: (_m, p, message: { readonly timeZone: string }) =>
				zonesOf(p).includes(message.timeZone) ? undefined : `${message.timeZone} isn't a time zone this editor offers.`,
		},
		SubmittedSchedule: {
			description: "Save the schedule being edited",
			enabled: (m, p) => canSubmit(m, p),
		},
		ClickedDelete: {
			description: "Ask to delete the routine (opens the confirmation)",
			enabled: (m, p) => !m.confirming && can(p, "delete"),
		},
		ConfirmedDelete: {
			description: "Delete the routine. Name it as your target.",
			consequential: true,
			enabled: (m, p) => m.confirming && can(p, "delete"),
			target: (_m, p) => ({ id: p.id, title: p.title, state: p.state }),
		},
	},
})

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		padding: space.xl,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		color: color.fg,
		fontSize: font.base,
	},
	// a proposed routine is lifted like an approval; its badge carries the color
	proposed: { backgroundColor: color.overlay, boxShadow: elevation.raised },
	ended: { opacity: 0.75, boxShadow: "none" },
	head: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	title: {
		margin: 0,
		flexGrow: 1,
		minWidth: 0,
		fontSize: font.base,
		fontWeight: 600,
		letterSpacing: "-0.01em",
		overflowWrap: "anywhere",
	},
	facts: {
		display: "grid",
		gridTemplateColumns: "max-content 1fr",
		gap: `${space.sm} ${space.xl}`,
		margin: 0,
		padding: `${space.md} ${space.lg}`,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	dt: { fontSize: font.sm, color: color.muted },
	dd: { margin: 0, fontSize: font.sm, minWidth: 0, overflowWrap: "anywhere" },
	parsed: { marginInlineStart: space.md, fontFamily: font.mono, fontVariantLigatures: "none", fontSize: font.xs, color: color.faint },
	zone: { color: color.muted },
	list: { display: "flex", flexDirection: "column", gap: space.lg },
	results: { display: "flex", flexWrap: "wrap", gap: `${space.xs} ${space.lg}`, margin: 0, padding: 0, listStyle: "none" },
	result: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		fontSize: font.xs,
		color: color.faint,
		fontVariantNumeric: "tabular-nums",
	},
	resultLink: {
		color: "inherit",
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm },
	editor: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		margin: 0,
		padding: space.lg,
		borderRadius: corner.control,
		borderWidth: 0,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	row: { display: "flex", flexWrap: "wrap", gap: space.md, alignItems: "flex-end" },
	grow: { flexGrow: 1, minWidth: 200 },
	select: { height: density.control },
	previewList: { margin: 0, paddingInlineStart: space.xl, fontSize: font.sm, color: color.muted },
	previewError: { margin: 0, fontSize: font.sm, color: color.danger },
	secret: { fontFamily: font.mono, fontVariantLigatures: "none", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
	hint: { margin: 0, fontSize: font.sm, color: color.faint },
})

const stateTone: Record<RoutineState, Tone> = {
	active: "success",
	paused: "warning",
	ended: "neutral",
	proposed: "warning",
	draft: "neutral",
}
const stateWords: Record<RoutineState, string> = {
	active: "Active",
	paused: "Paused",
	ended: "Ended",
	proposed: "Waiting for you",
	draft: "Draft",
}
const resultTone: Record<RunStatus, Tone> = {
	queued: "neutral",
	running: "info",
	waiting: "warning",
	succeeded: "success",
	failed: "danger",
	stopped: "neutral",
	skipped: "neutral",
	refused: "danger",
}
const resultWords: Record<RunStatus, string> = {
	queued: "Queued",
	running: "Running",
	waiting: "Waiting",
	succeeded: "Succeeded",
	failed: "Failed",
	stopped: "Stopped",
	skipped: "Skipped",
	refused: "Refused",
}
const triggerWords = { schedule: "Schedule", event: "Trigger", webhook: "Webhook", manual: "Trigger" } as const

/**
 * A routine card. Put several in a `RoutineList`. Give each a `key`.
 *
 *   RoutineCard(h, { key: r.id, props: { ...r, timeZone: me.timeZone, can: ["pause", "resume", "test"] },
 *     onEmit: { RequestedPause: ({ id }) => Msg.RequestedPauseRoutine({ id }), ... } })
 */
export const RoutineCard = Html.component({
	name: "RoutineCard",
	props: RoutineCardProps,
	model: RoutineCardModel,
	message: RoutineCardMessage,
	events: RoutineCardEvents,
	reads: { locale: localeSource },
	restore: (model) => ({
		...model,
		nonce: makeRequestNonce(),
		// The app may have cancelled an unanswered preview when its route unmounted.
		previewRequest: model.previewResult === null ? null : model.previewRequest,
	}),
}).make({
	init: ({ props }) => ({
		nonce: makeRequestNonce(),
		seq: 0,
		...clearPreview,
		editing: false,
		draft: "",
		zone: props.timeZone,
		confirming: false,
	}),
	subscriptions: ($) => {
		const preview = $.props.requirePreview === true ? $.props.preview : undefined
		return [
			RoutineCardAgent($),
			needsPreviewRequest($.model, $.props) &&
				Subscription.make("routine-preview-request", $.model.nonce, () => Stream.make(RoutineCardMessage.RefreshPreview())),
			preview?.request !== undefined && matchesPreviewRequest($.model, preview) &&
				Subscription.make("routine-preview-result", preview.request, () => Stream.make(RoutineCardMessage.ReceivedPreview({ preview }))),
		]
	},
	update: {
		ClickedPause: ($) => (canPause($.props) ? $.emit(RoutineCardEvents.RequestedPause({ id: $.props.id })) : $.model),
		ClickedResume: ($) =>
			canResume($.props) ? $.emit(RoutineCardEvents.RequestedResume({ id: $.props.id })) : $.model,
		ClickedTest: ($) => (canTest($.props) ? $.emit(RoutineCardEvents.RequestedTest({ id: $.props.id })) : $.model),
		ClickedApprove: ($) =>
			canAnswer($.props, "approve") ? $.emit(RoutineCardEvents.RequestedApprove({ id: $.props.id })) : $.model,
		ClickedDecline: ($) =>
			canAnswer($.props, "decline") ? $.emit(RoutineCardEvents.RequestedDecline({ id: $.props.id })) : $.model,
		ClickedEditSchedule: ($) => {
			if (!canReschedule($.props)) return $.model
			// after a refusal, reopen on what the person typed; otherwise on the current schedule
			const draft = refusalOf($.props.outcome) !== null && $.model.draft !== "" ? $.model.draft : $.props.trigger.text
			return editSchedule($, draft, timeZoneOf($, $.props.timeZone))
		},
		UpdatedSchedule: ($, { text }) =>
			$.model.editing ? editSchedule($, text, $.model.zone) : $.model,
		PickedTimeZone: ($, { timeZone }) =>
			$.model.editing ? editSchedule($, $.model.draft, timeZone) : $.model,
		RefreshPreview: ($) =>
			needsPreviewRequest($.model, $.props) ? editSchedule($, $.model.draft, $.model.zone) : $.model,
		ReceivedPreview: ($, { preview }) =>
			$.props.requirePreview === true && matchesPreviewRequest($.model, preview)
				? $.evolve({ previewResult: preview })
				: $.model,
		SubmittedSchedule: ($) =>
			canSubmit($.model, $.props)
				? $.evolve({ editing: false, ...clearPreview }).emit(
						RoutineCardEvents.RequestedReschedule({
							id: $.props.id,
							text: $.model.draft.trim(),
							timeZone: $.model.zone,
						}),
					)
				: $.model,
		ClickedCancelEdit: ($) => $.evolve({ editing: false, draft: "", ...clearPreview }),
		ClickedDelete: ($) => (can($.props, "delete") ? $.evolve({ confirming: true }) : $.model),
		ClickedCancelDelete: ($) => $.evolve({ confirming: false }),
		ConfirmedDelete: ($) =>
			$.model.confirming && can($.props, "delete")
				? $.evolve({ confirming: false }).emit(RoutineCardEvents.RequestedDelete({ id: $.props.id }))
				: $.evolve({ confirming: false }),
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const where = { timeZone: p.timeZone, locale: p.locale }
		const dateOptions = { year: p.showYear === true }
		const titleId = `routine-${p.id}-title`
		const pending = pendingOf(p.outcome)
		const busy = (action: RoutineAction, label: string, busyLabel: string) => ButtonLabel(h, pending === action, label, busyLabel)
		const preview = previewFor(p, model)
		const deleteLabel = p.labels?.delete ?? "Delete"
		return h.article
			.attrs({
				"aria-labelledby": titleId,
				"aria-busy": pending !== null ? "true" : undefined,
				...sx(styles.card, p.state === "proposed" && styles.proposed, p.state === "ended" && styles.ended),
			})
			.children(
				h.header
					.attrs(sx(styles.head))
					.children(
						h.h3.attrs({ id: titleId, ...sx(styles.title) }).children(p.title),
						StatusBadge(h, { tone: stateTone[p.state], label: p.stateLabel ?? stateWords[p.state] }),
					),
				h.dl
					.attrs(sx(styles.facts))
					.children(
						h.dt.attrs(sx(styles.dt)).children(triggerWords[p.trigger.kind]),
						h.dd
							.attrs(sx(styles.dd))
							.children(
								p.trigger.text,
								p.trigger.parsed !== undefined && h.code.attrs(sx(styles.parsed)).children(p.trigger.parsed),
							),
						p.trigger.kind === "schedule" && h.dt.attrs(sx(styles.dt)).children(t(h, "routine.timeZone")),
						p.trigger.kind === "schedule" && h.dd.attrs(sx(styles.dd, styles.zone)).children(p.timeZone),
						p.nextRun !== undefined && h.dt.attrs(sx(styles.dt)).children(t(h, "routine.nextRun")),
						p.nextRun !== undefined &&
							h.dd
								.attrs(sx(styles.dd))
								.children(
									p.nextRun === null ? (p.state === "paused" ? t(h, "routine.notWhilePaused") : t(h, "routine.nothingScheduled")) : h.time.attrs({ datetime: p.nextRun }).children(formatDateTime(p.nextRun, where, { ...dateOptions, zone: true })),
								),
					),
				p.webhook !== undefined &&
					h.div.attrs(sx(styles.editor)).children(
						h.label
							.attrs(sx(field.label))
							.children(
								t(h, "routine.address"),
								h.input
									.attrs({ type: "text", readonly: "readonly", ...sx(field.input, styles.secret) })
									.value(p.webhook.url),
							),
						p.webhook.secret !== undefined &&
							h.label.attrs(sx(field.label)).children(
								t(h, "routine.key"),
								h.input
									.attrs({
										type: "text",
										readonly: "readonly",
										autocomplete: "off",
										...sx(field.input, styles.secret),
									})
									.value(Redacted.value(p.webhook.secret)),
							),
						p.webhook.secret !== undefined &&
							h.p.attrs(sx(styles.hint)).children(t(h, "routine.copyTheKeyNow")),
					),
				p.state === "paused" &&
					p.pausedReason !== undefined &&
					Callout(h, { tone: "warning" }, p.pausedReason),
				p.readOnly !== undefined && Callout(h, { tone: "neutral" }, p.readOnly),
				refusalOf(p.outcome) !== null && Callout(h, { tone: "danger" }, refusalOf(p.outcome) ?? ""),
				p.lastResults !== undefined &&
					p.lastResults.length > 0 &&
					h.ul.attrs({ "aria-label": t(h, "routine.recentResults"), ...sx(styles.results) }).children(
						...p.lastResults.map((r) => {
							const label = `${resultWords[r.status]} · ${formatDateTime(r.at, where, dateOptions)}${r.reason === undefined ? "" : ` · ${r.reason}`}`
							return h.li
								.key(r.id)
								.attrs(sx(styles.result))
								.children(
									StatusBadge(h, { tone: resultTone[r.status], label: resultWords[r.status] }),
									r.href === undefined
										? h.span.children(formatDateTime(r.at, where, dateOptions))
										: h.a
												.attrs({ href: r.href, "aria-label": label, ...sx(styles.resultLink) })
												.children(formatDateTime(r.at, where, dateOptions)),
								)
						}),
					),
				model.editing &&
					h.form
						.attrs({ "aria-label": t(h, "routine.scheduleForTitle", { title: p.title }), ...sx(styles.editor) })
						.on("submit", RoutineCardMessage.SubmittedSchedule())
						.children(
							h.div.attrs(sx(styles.row)).children(
								h.label.attrs(sx(field.label, styles.grow)).children(
									t(h, "routine.whenShouldItRun"),
									h.input
										.attrs({
											type: "text",
											name: "schedule",
											required: "required",
											autocomplete: "off",
											...sx(field.input),
										})
										.value(model.draft)
										.on("input", ({ value }) => RoutineCardMessage.UpdatedSchedule({ text: value })),
								),
								h.label.attrs(sx(field.label)).children(
									t(h, "routine.timeZone"),
									h.select
										.attrs({ name: "timeZone", ...sx(field.input, styles.select) })
										.value(model.zone)
										.on("change", ({ value }) => RoutineCardMessage.PickedTimeZone({ timeZone: value }))
										.children(...zonesOf(withLocale(h, p)).map((z) => h.option.key(z).attrs({ value: z }).children(z))),
								),
							),
							h.div
								.attrs({ role: "status", "aria-live": "polite" })
								.children(
									p.requirePreview === true && preview === undefined && model.draft.trim() !== "" && canReschedule(p) &&
										h.p.attrs(sx(styles.hint)).children(t(h, "routine.checkingSchedule")),
									preview?.error !== undefined && h.p.attrs(sx(styles.previewError)).children(preview.error),
									preview !== undefined &&
										preview.error === undefined &&
										h.p
											.attrs(sx(styles.hint))
											.children(preview.parsed !== undefined ? t(h, "routine.understoodAsParsed", { parsed: preview.parsed }) : t(h, "routine.nextRuns2")),
									preview !== undefined &&
										preview.error === undefined &&
										preview.nextRuns.length > 0 &&
										h.ol
											.attrs({ "aria-label": t(h, "routine.nextRuns"), ...sx(styles.previewList) })
											.children(
												...preview.nextRuns.map((at) =>
													h.li
														.key(at)
														.children(
															h.time
																.attrs({ datetime: at })
																.children(
																	formatDateTime(at, { timeZone: model.zone, locale: p.locale }, { ...dateOptions, zone: true }),
																),
														),
												),
											),
								),
							h.div
								.attrs(sx(styles.actions))
								.children(
									Button(h, { type: "submit", tone: "primary", size: "sm" })
										.disabled(!canSubmit(model, p))
										.children(t(h, "routine.saveSchedule")),
									Button(h, { size: "sm", emphasis: "ghost" })
										.on("click", RoutineCardMessage.ClickedCancelEdit())
										.children(t(h, "routine.cancel")),
								),
						),
				h.div.attrs(sx(styles.actions)).children(
					p.state === "proposed" &&
						p.can.includes("approve") &&
						Button(h, { tone: "primary", size: "sm" })
							.disabled(!canAnswer(p, "approve"))
							.on("click", RoutineCardMessage.ClickedApprove())
							.children(busy("approve", "Approve", "Approving…")),
					p.state === "proposed" &&
						p.can.includes("decline") &&
						Button(h, { size: "sm" })
							.disabled(!canAnswer(p, "decline"))
							.on("click", RoutineCardMessage.ClickedDecline())
							.children(busy("decline", "Decline", "Declining…")),
					p.state === "active" &&
						p.can.includes("pause") &&
						Button(h, { size: "sm" })
							.disabled(!canPause(p))
							.on("click", RoutineCardMessage.ClickedPause())
							.children(busy("pause", "Pause", "Pausing…")),
					p.state === "paused" &&
						p.can.includes("resume") &&
						Button(h, { size: "sm", tone: "primary", emphasis: "soft" })
							.disabled(!canResume(p))
							.on("click", RoutineCardMessage.ClickedResume())
							.children(busy("resume", "Resume", "Resuming…")),
					p.can.includes("test") &&
						p.state !== "ended" &&
						Button(h, { size: "sm" })
							.disabled(!canTest(p))
							.on("click", RoutineCardMessage.ClickedTest())
							.children(busy("test", p.labels?.test ?? "Test", "Running…")),
					p.can.includes("reschedule") &&
						p.trigger.kind === "schedule" &&
						p.state !== "ended" &&
						!model.editing &&
						Button(h, { size: "sm", emphasis: "ghost" })
							.disabled(!canReschedule(p))
							.on("click", RoutineCardMessage.ClickedEditSchedule())
							.children(busy("reschedule", "Edit schedule", "Saving…")),
					p.can.includes("delete") &&
						Button(h, { size: "sm", tone: "danger", emphasis: "ghost" })
							.disabled(!can(p, "delete"))
							.on("click", RoutineCardMessage.ClickedDelete())
							.children(busy("delete", deleteLabel, "Deleting…")),
				),
				ConfirmDialog(h, {
					open: model.confirming,
					title: `${deleteLabel} “${p.title}”?`,
					description: "It stops running and won't start again. Past runs stay in the history.",
					confirmLabel: deleteLabel,
					onCancel: RoutineCardMessage.ClickedCancelDelete(),
					onConfirm: RoutineCardMessage.ConfirmedDelete(),
				}),
			)
	},
})

/** Routine cards with their loading and empty states. */
export const RoutineList = <M, C extends View.Children<M>>(
	h: Html.H<M>,
	options: {
		/** `loading` shows a placeholder while the routines load */
		readonly status: "loading" | "ready"
		/** what the list is of, for screen readers; `Routines` by default */
		readonly label?: string
		/** "No routines yet", "Ask the agent to do something on a schedule" */
		readonly empty: { readonly title: string; readonly hint?: string }
		/** the routine cards */
		readonly children: C
	},
) =>
	options.status === "loading"
		? SkeletonList(h, { label: t(h, "routine.loadingRoutines"), shape: "block" })
		: options.children.length === 0
			? EmptyState(h, options.empty)
			: h.section.attrs({ "aria-label": options.label ?? t(h, "routine.routines"), ...sx(styles.list) }).children(options.children)
