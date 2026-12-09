import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { isLive, RunStatus, RunSummary } from "./domain/Run.ts"
import { Notice } from "./domain/Notice.ts"
import { localeSource } from "./locale/key.ts"
import { runsLabels } from "./locale/en/runs.ts"
import type { Tone } from "./variants.ts"
import { themeSource } from "./theme/key.ts"

// Run History's state, apart from how it's drawn: which runs are ticked, the outcome they're filtered
// by, how many pages are drawn, and the replay or delete waiting for a person to confirm. The browser's
// table and the phone's list draw this same core.

type LabelKey = keyof typeof runsLabels
export const statusTone: Record<RunStatus, Tone> = {
	queued: "neutral",
	running: "info",
	waiting: "warning",
	succeeded: "success",
	failed: "danger",
	stopped: "neutral",
	skipped: "neutral",
	refused: "danger",
}
export const statusWords: Record<RunStatus, string> = {
	queued: "Queued",
	running: "Running",
	waiting: "Waiting for you",
	succeeded: "Succeeded",
	failed: "Failed",
	stopped: "Stopped",
	skipped: "Skipped",
	refused: "Refused",
}
export const live = isLive

export const canReplay = (run: RunSummary, from: "failed" | "start") =>
	!live(run.status) && run.can.includes(from === "failed" ? "replay" : "replayFromStart")
export const canStop = (run: RunSummary) => live(run.status) && run.can.includes("stop")
export const canDelete = (run: RunSummary) => !live(run.status) && run.can.includes("delete")

export const Pending = /* @__PURE__ */ Schema.NullOr(
	Schema.Struct({
		action: Schema.Literals(["replay", "delete"]),
		from: Schema.Literals(["failed", "start"]),
		ids: Schema.Array(Schema.String),
		/** a replay from this step, rather than from the failed step or the start */
		step: Schema.optionalKey(Schema.String),
	}),
)

/** Which runs the history shows: every run, or those with one kind of outcome. */
export const RunFilter = /* @__PURE__ */ Schema.Literals(["all", "failed", "succeeded", "active", "other"])
export type RunFilter = typeof RunFilter.Type
export const filterOf = (run: RunSummary): Exclude<RunFilter, "all"> =>
	run.status === "failed" || run.status === "refused"
		? "failed"
		: run.status === "succeeded"
			? "succeeded"
			: live(run.status)
				? "active"
				: "other"
export const filterWords = {
	all: "runs.all",
	failed: "runs.failed",
	succeeded: "runs.succeeded",
	active: "runs.inProgress",
	other: "runs.stoppedOrSkipped",
} as const satisfies Record<RunFilter, LabelKey>

export const RunHistoryProps = /* @__PURE__ */ Schema.Struct({
	/** the runs to list, newest first */
	runs: Schema.Array(RunSummary),
	/** `loading` shows placeholder rows */
	status: Schema.Literals(["loading", "ready"]),
	/** what the list is of, for screen readers and agents: "Automation history" */
	label: Schema.String,
	/** the person's time zone (IANA) */
	timeZone: Schema.String,
	/** the locale dates and numbers are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/** the run whose detail is open */
	selected: Schema.optional(Schema.NullOr(Schema.String)),
	/** checkboxes and bulk replay or delete */
	selectable: Schema.optional(Schema.Boolean),
	/** false hides the chips that filter by outcome, for a page that filters the runs itself */
	filters: Schema.optional(Schema.Boolean),
	/** metadata columns to omit from the history table when the product doesn't show them */
	hideColumns: Schema.optional(Schema.Array(Schema.Literals(["trigger", "duration", "cost"]))),
	/** a bulk outcome or a refusal: "2 of 5 runs couldn't be replayed: the automation is off." */
	notice: Schema.optional(Schema.NullOr(Notice)),
	/** what an empty history says, with a hint at what to do next */
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.optional(Schema.String) })),
	/** older runs exist beyond these: shows "Load older runs" */
	hasMore: Schema.optional(Schema.Boolean),
	/** the old name of `hasMore` */
	more: Schema.optional(Schema.Boolean),
	/** older runs are loading */
	loadingMore: Schema.optional(Schema.Boolean),
	/** the id agents know this list by; `runs:<label>` by default */
	agentId: Schema.optional(Schema.String),
})
export type RunHistoryProps = typeof RunHistoryProps.Type

/** Runs drawn at first, and how many more each Show more draws, of the runs already loaded. */
export const RUN_PAGE = 100

export const RunHistoryModel = /* @__PURE__ */ Schema.Struct({
	checked: Schema.Array(Schema.String), confirming: Pending, filter: RunFilter,
	/** pages drawn past the first: thousands of runs draw a page at a time */
	pages: Schema.optional(Schema.Number),
})
export type RunHistoryModel = typeof RunHistoryModel.Type

export const RunHistoryMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedRun: { id: Schema.String },
	ToggledRun: { id: Schema.String, checked: Schema.Boolean },
	ToggledAll: { checked: Schema.Boolean },
	ClickedReplay: { id: Schema.String, from: Schema.Literals(["failed", "start"]) },
	ClickedStop: { id: Schema.String },
	ClickedDelete: { id: Schema.String },
	ClickedReplayChecked: {},
	ClickedDeleteChecked: {},
	ClickedCancelConfirm: {},
	ConfirmedAction: {},
	ClickedFilter: { filter: RunFilter },
	ClickedMore: {},
})

export const RunHistoryEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a row without an href was opened: show its detail */
	RequestedOpen: { id: Schema.String },
	/** run these runs again, from their failed step or from the start, after the person confirmed */
	RequestedReplay: { ids: Schema.Array(Schema.String), from: Schema.Literals(["failed", "start"]) },
	/** stop a run in progress */
	RequestedStop: { id: Schema.String },
	/** delete these runs, after the person confirmed */
	RequestedDelete: { ids: Schema.Array(Schema.String) },
	/** load the runs older than these */
	RequestedMore: {},
})

export const find = (props: RunHistoryProps, id: string) => props.runs.find((r) => r.id === id)
export const checkedRuns = (model: RunHistoryModel, props: RunHistoryProps) =>
	props.runs.filter((r) => model.checked.includes(r.id))

/** Replays now, or asks first when any of the runs has side effects. */
const replay = (
	$: { readonly model: RunHistoryModel; readonly props: RunHistoryProps },
	runs: ReadonlyArray<RunSummary>,
	from: "failed" | "start",
) => {
	const ok = runs.filter((r) => canReplay(r, from))
	if (ok.length === 0) return { emit: null, confirm: null }
	const ids = ok.map((r) => r.id)
	return ok.some((r) => r.sideEffects === true)
		? { emit: null, confirm: { action: "replay" as const, from, ids } }
		: { emit: RunHistoryEvents.RequestedReplay({ ids, from }), confirm: null }
}

/** The outcome the chips filter by: all, when the chips are off or none of the runs has it. */
export const filterIn = (p: RunHistoryProps, model: RunHistoryModel) => {
	if (p.filters === false || model.filter === "all") return "all"
	return p.runs.some((r) => filterOf(r) === model.filter) ? model.filter : "all"
}
export const shownOf = (p: RunHistoryProps, model: RunHistoryModel) => {
	const filter = filterIn(p, model)
	return filter === "all" ? p.runs : p.runs.filter((r) => filterOf(r) === filter)
}


const RunHistoryDefinition = /* @__PURE__ */ Component.define({
	name: "RunHistory",
	props: RunHistoryProps,
	model: RunHistoryModel,
	message: RunHistoryMessage,
	events: RunHistoryEvents,
	reads: { locale: localeSource, theme: themeSource },
})

export const RunHistoryLogic = /* @__PURE__ */ RunHistoryDefinition.logic({
	init: () => ({ checked: [], confirming: null, filter: "all" }),
	update: ($, message) =>
		RunHistoryMessage.match(message, {
			ClickedRun: ({ id }) =>
				find($.props, id) === undefined ? $.model : $.emit(RunHistoryEvents.RequestedOpen({ id })),
			ToggledRun: ({ id, checked }) =>
				$.evolve({ checked: (c) => (checked ? [...c.filter((x) => x !== id), id] : c.filter((x) => x !== id)) }),
			ToggledAll: ({ checked }) =>
				$.evolve({
					checked: checked ? $.props.runs.filter((r) => $.model.filter === "all" || filterOf(r) === $.model.filter).map((r) => r.id) : [],
				}),
			ClickedReplay: ({ id, from }) => {
				const run = find($.props, id)
				const next = run === undefined ? { emit: null, confirm: null } : replay($, [run], from)
				return next.emit !== null
					? $.emit(next.emit)
					: next.confirm !== null
						? $.evolve({ confirming: next.confirm })
						: $.model
			},
			ClickedReplayChecked: () => {
				const next = replay($, checkedRuns($.model, $.props), "failed")
				return next.emit !== null
					? $.evolve({ checked: [] }).emit(next.emit)
					: next.confirm !== null
						? $.evolve({ confirming: next.confirm })
						: $.model
			},
			ClickedStop: ({ id }) => {
				const run = find($.props, id)
				return run !== undefined && canStop(run) ? $.emit(RunHistoryEvents.RequestedStop({ id })) : $.model
			},
			ClickedDelete: ({ id }) => {
				const run = find($.props, id)
				return run !== undefined && canDelete(run)
					? $.evolve({ confirming: { action: "delete", from: "failed", ids: [id] } })
					: $.model
			},
			ClickedDeleteChecked: () => {
				const ids = checkedRuns($.model, $.props)
					.filter(canDelete)
					.map((r) => r.id)
				return ids.length === 0 ? $.model : $.evolve({ confirming: { action: "delete", from: "failed", ids } })
			},
			ClickedCancelConfirm: () => $.evolve({ confirming: null }),
			ClickedFilter: ({ filter }) => $.evolve({ filter, checked: [], pages: 0 }),
			// the runs already here draw first; past them, the app loads older ones
			ClickedMore: () => {
				const pages = $.model.pages ?? 0
				if (shownOf($.props, $.model).length > (pages + 1) * RUN_PAGE) return $.evolve({ pages: pages + 1 })
				return ($.props.hasMore ?? $.props.more) === true && $.props.loadingMore !== true ? $.emit(RunHistoryEvents.RequestedMore()) : $.model
			},
			ConfirmedAction: () => {
				const pending = $.model.confirming
				if (pending === null) return $.model
				const after = $.evolve({ confirming: null, checked: [] })
				return pending.action === "delete"
					? after.emit(RunHistoryEvents.RequestedDelete({ ids: pending.ids }))
					: after.emit(RunHistoryEvents.RequestedReplay({ ids: pending.ids, from: pending.from }))
			},
		}),
})
