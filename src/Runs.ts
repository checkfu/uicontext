import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Toolbar } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button } from "./Button.ts"
import { Menu } from "./Menu.ts"
import { sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, font, space, stroke, density, weight } from "./tokens.stylex.ts"
import { Tone } from "./variants.ts"
import { LoadMore } from "./QueryView.ts"
import { EmptyState } from "./States.ts"
import { SkeletonList } from "./Skeleton.ts"
import { formatAmount } from "./domain/Format.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { formatDateTime, formatDuration } from "./domain/Time.ts"
import { Notice } from "./domain/Notice.ts"
import { StatusBadge, VisuallyHidden } from "./StatusBadge.ts"
import { type Step, AgentPlan } from "./AgentPlan.ts"
import { refusalOf } from "./domain/Outcome.ts"
import { isLive, RunStatus, RunStep, RunSummary } from "./domain/Run.ts"
import { Callout } from "./Callout.ts"
import { only } from "./Emit.ts"
import { labels, localeOf, localeSource, timeZoneOf, withLocale } from "./Locale.ts"
import { runsLabels } from "./locale/en/runs.ts"

const english = runsLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

// Run History: run history and run detail. A run is one execution of a routine, automation, agent or
// workflow: its status, what triggered it, when, how long, what it cost, and, in the detail, each
// step. Replay where the product allows; a replay with side effects (it sends, writes or charges
// again) asks a person first, and agents must name the runs they replay.

export { RunStatus }

export { RunAction, RunStep, RunSummary } from "./domain/Run.ts"

const statusTone: Record<RunStatus, Tone> = {
	queued: "neutral",
	running: "info",
	waiting: "warning",
	succeeded: "success",
	failed: "danger",
	stopped: "neutral",
	skipped: "neutral",
	refused: "danger",
}
const statusWords: Record<RunStatus, string> = {
	queued: "Queued",
	running: "Running",
	waiting: "Waiting for you",
	succeeded: "Succeeded",
	failed: "Failed",
	stopped: "Stopped",
	skipped: "Skipped",
	refused: "Refused",
}
const live = isLive

const canReplay = (run: RunSummary, from: "failed" | "start") =>
	!live(run.status) && run.can.includes(from === "failed" ? "replay" : "replayFromStart")
const canStop = (run: RunSummary) => live(run.status) && run.can.includes("stop")
const canDelete = (run: RunSummary) => !live(run.status) && run.can.includes("delete")

const Pending = Schema.NullOr(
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
const filterOf = (run: RunSummary): Exclude<RunFilter, "all"> =>
	run.status === "failed" || run.status === "refused"
		? "failed"
		: run.status === "succeeded"
			? "succeeded"
			: live(run.status)
				? "active"
				: "other"
const filterWords = {
	all: "runs.all",
	failed: "runs.failed",
	succeeded: "runs.succeeded",
	active: "runs.inProgress",
	other: "runs.stoppedOrSkipped",
} as const satisfies Record<RunFilter, LabelKey>

const phone = "@container (max-width: 520px)"
const medium = "@container (min-width: 521px) and (max-width: 880px)"
const styles = stylex.create({
	wrap: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0, containerType: "inline-size" },
	scroll: { overflowX: "auto" },
	// the label and, while runs are ticked, their actions: one row of fixed height, so ticking doesn't move the table
	bar: { display: "flex", alignItems: "center", gap: space.md, minHeight: 28 },
	label: { flexGrow: 1, margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg, letterSpacing: "-0.01em" },
	// in a container narrower than the full table, the trigger and duration columns give way to the actions (both are in the detail)
	wide: { display: { default: null, "@container (max-width: 880px)": "none" } },
	// in a narrow container the actions stay pinned to the end while the other columns scroll
	actionsCell: {
		position: { default: null, "@container (min-width: 521px) and (max-width: 880px)": "sticky" },
		insetInlineEnd: 0,
		backgroundColor: { default: null, "@container (min-width: 521px) and (max-width: 880px)": color.panel },
		// fixed shape: pinned over the scrolling columns, an edge and a soft shadow say the run's title runs on beneath it
		boxShadow: {
			default: null,
			"@container (min-width: 521px) and (max-width: 880px)": `inset 1px 0 0 ${color.line}, -8px 0 12px -8px ${tint.fgStrong}`,
		},
	},
	actionsSelected: { backgroundColor: { default: null, "@container (min-width: 521px) and (max-width: 880px)": color.selected } },
	table: { width: "100%", borderCollapse: "collapse", fontSize: font.sm, color: color.fg, display: { default: null, [phone]: "block" } },
	// On a phone each run is a card of lines instead of a row that scrolls sideways: its title and cost,
	// then its status and when it started, then its actions. The column headings go; the box to tick
	// every run stays.
	body: { display: { default: null, [phone]: "block" } },
	headRow: { display: { default: null, [phone]: "flex" } },
	headCell: { display: { default: null, [phone]: "none" } },
	// at medium width when it started and what it cost move under the run's title, so nothing scrolls beneath the actions
	headCellWide: { display: { default: null, [phone]: "none", [medium]: "none" } },
	cellWide: { display: { default: null, [phone]: "block", [medium]: "none" } },
	mediumOnly: { display: { default: "none", [medium]: "block" } },
	row: {
		display: { default: null, [phone]: "grid" },
		gridTemplateColumns: { default: null, [phone]: "auto auto minmax(0, 1fr) auto" },
		gridTemplateAreas: { default: null, [phone]: '"select run run cost" "select status started started" "select actions actions actions"' },
		alignItems: { default: null, [phone]: "center" },
		rowGap: { default: null, [phone]: space.xs },
		paddingBlock: { default: null, [phone]: space.md },
		borderBottomWidth: { default: null, [phone]: 1 },
		borderBottomStyle: { default: null, [phone]: "solid" },
		borderBottomColor: { default: null, [phone]: color.line },
	},
	cellPhone: {
		display: { default: null, [phone]: "block" },
		height: { default: null, [phone]: "auto" },
		paddingBlock: { default: null, [phone]: 0 },
		borderBottomWidth: { default: null, [phone]: 0 },
	},
	selectArea: { gridArea: { default: null, [phone]: "select" }, alignSelf: { default: null, [phone]: "start" } },
	runArea: { gridArea: { default: null, [phone]: "run" } },
	statusArea: { gridArea: { default: null, [phone]: "status" } },
	startedArea: { gridArea: { default: null, [phone]: "started" }, paddingInlineStart: { default: null, [phone]: 0 } },
	costArea: { gridArea: { default: null, [phone]: "cost" }, alignSelf: { default: null, [phone]: "start" } },
	actionsArea: { gridArea: { default: null, [phone]: "actions" } },
	// a run whose only action is its menu keeps the menu at the end of the status line, not on a line of its own
	rowMenuOnly: { gridTemplateAreas: { default: null, [phone]: '"select run run cost" "select status started actions"' } },
	actionsEnd: { justifyContent: { default: "flex-end", [phone]: "flex-end" } },
	actionsStart: { justifyContent: { default: "flex-end", [phone]: "flex-start" } },
	groupPhone: { display: { default: null, [phone]: "block" } },
	th: {
		paddingInline: space.md,
		paddingBlock: space.sm,
		height: 36,
		textAlign: "start",
		fontSize: font.xs,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
		color: color.muted,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	group: {
		paddingInline: space.md,
		paddingTop: space.lg,
		paddingBottom: space.xs,
		textAlign: "start",
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.muted,
	},
	td: {
		height: 44,
		paddingInline: space.md,
		paddingBlock: space.sm,
		verticalAlign: "middle",
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	selectedRow: { backgroundColor: color.selected },
	num: { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: color.faint },
	muted: { color: color.muted, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	titleCell: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: { default: 160, "@container (max-width: 520px)": 140 } },
	titleLink: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		font: "inherit",
		fontWeight: weight.medium,
		textAlign: "start",
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		textUnderlineOffset: 2,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: `calc(${corner.control} - 2px)`,
		// a whole line a finger can hit on a touch screen
		display: { default: null, "@media (pointer: coarse)": "inline-flex" },
		alignItems: "center",
		minBlockSize: { default: null, "@media (pointer: coarse)": density.control },
	},
	sub: { fontSize: font.xs, color: color.faint },
	reason: { fontSize: font.xs, color: color.danger },
	tag: {
		display: "inline-flex",
		alignItems: "center",
		height: 18,
		marginInlineStart: space.sm,
		paddingInline: space.sm,
		borderRadius: corner.pill,
		backgroundColor: color.selected,
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.muted,
		verticalAlign: "middle",
	},
	actions: { display: "flex", gap: space.xs, justifyContent: "flex-end" },
	bulk: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.sm,
		fontSize: font.sm,
		color: color.muted,
	},
	check: { width: 16, height: 16, margin: 0, accentColor: color.accent },
	// around a checkbox: nothing on a mouse; on a touch screen, 44px a finger can hit
	checkHit: {
		display: { default: "contents", "@media (pointer: coarse)": "inline-grid" },
		placeItems: "center",
		verticalAlign: "middle",
		position: "relative",
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	filters: { display: "flex", flexWrap: "wrap", gap: space.xs },
	filter: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: { default: 26, "@media (pointer: coarse)": density.control },
		minInlineSize: { default: null, "@media (pointer: coarse)": density.control },
		justifyContent: "center",
		paddingInline: space.md,
		borderRadius: corner.pill,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	filterOn: { backgroundColor: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, borderColor: color.fg, color: color.accentFg },
	filterCount: { fontVariantNumeric: "tabular-nums", opacity: 0.75 },
	problems: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	problemWhy: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: 1.5, overflowWrap: "anywhere" },
	problem: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		padding: space.md,
		borderRadius: corner.control,
		borderInlineStartWidth: 3,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.danger,
		backgroundColor: `color-mix(in srgb, ${color.danger} 6%, ${color.panel})`,
		fontSize: font.sm,
	},
	problemTitle: { fontWeight: weight.semibold },
	problemActions: { display: "flex", flexWrap: "wrap", gap: space.sm },
	detail: { display: "flex", flexDirection: "column", gap: space.lg, color: color.fg, fontSize: font.base },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
	h: { margin: 0, flexGrow: 1, fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: "-0.01em" },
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
	reasons: {
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		margin: 0,
		padding: 0,
		listStyle: "none",
		fontSize: font.sm,
	},
	link: {
		color: color.accent,
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
})

// ---------------------------------------------------------------------------
// RunHistory
// ---------------------------------------------------------------------------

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

const RunHistoryModel = /* @__PURE__ */ Schema.Struct({
	checked: Schema.Array(Schema.String), confirming: Pending, filter: RunFilter,
	/** pages drawn past the first: thousands of runs draw a page at a time */
	pages: Schema.optional(Schema.Number),
})
type RunHistoryModel = typeof RunHistoryModel.Type

const RunHistoryMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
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

const find = (props: RunHistoryProps, id: string) => props.runs.find((r) => r.id === id)
const checkedRuns = (model: RunHistoryModel, props: RunHistoryProps) =>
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

/** Agents read recent runs, open one, replay or stop runs, and delete them; replays with side effects and deletes need a person's confirmation and a named target. */
const RunHistoryAgent = Agent.contract({
	component: "RunHistory",
	message: RunHistoryMessage,
	id: (props: RunHistoryProps) => props.agentId ?? `runs:${props.label}`,
	label: (_model: RunHistoryModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			runs: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					title: Schema.String,
					status: Schema.String,
					startedAt: Schema.String,
					reason: Schema.NullOr(Schema.String),
				}),
			),
			more: Schema.Number,
			checked: Schema.Array(Schema.String),
			confirming: Pending,
		}),
		from: (model, props) => ({
			runs: props.runs.slice(0, 15).map((r) => ({
				id: r.id,
				title: r.title.slice(0, 60),
				status: r.status,
				startedAt: r.startedAt,
				reason: r.reason ?? null,
			})),
			more: Math.max(0, props.runs.length - 15),
			checked: model.checked,
			confirming: model.confirming,
		}),
	},
	choices: (_model, props) =>
		props.runs.map((r) => ({ value: r.id, label: `${r.title} · ${r.status} · ${r.startedAt}` })),
	actions: {
		ClickedRun: {
			description: "Open a run's detail by id",
			check: (_m, p, msg: { readonly id: string }) => (find(p, msg.id) === undefined ? `No run ${msg.id}.` : undefined),
		},
		ToggledRun: {
			description: "Tick or untick a run for a bulk action",
			enabled: (_m, p) => p.selectable === true,
			check: (_m, p, msg: { readonly id: string }) => (find(p, msg.id) === undefined ? `No run ${msg.id}.` : undefined),
		},
		ClickedReplay: {
			description: "Replay a run, from the failed step or from the start. With side effects this opens a confirmation.",
			check: (_m, p, msg: { readonly id: string; readonly from: "failed" | "start" }) => {
				const run = find(p, msg.id)
				return run === undefined
					? `No run ${msg.id}.`
					: canReplay(run, msg.from)
						? undefined
						: `${msg.id} can't be replayed that way.`
			},
		},
		ClickedStop: {
			description: "Stop a queued or running run",
			check: (_m, p, msg: { readonly id: string }) => {
				const run = find(p, msg.id)
				return run !== undefined && canStop(run) ? undefined : `${msg.id} isn't running, or can't be stopped.`
			},
		},
		ClickedDelete: {
			description: "Ask to delete a run (opens the confirmation)",
			check: (_m, p, msg: { readonly id: string }) => {
				const run = find(p, msg.id)
				return run !== undefined && canDelete(run) ? undefined : `${msg.id} can't be deleted.`
			},
		},
		ClickedReplayChecked: { description: "Replay the ticked runs", enabled: (m) => m.checked.length > 0 },
		ClickedDeleteChecked: { description: "Ask to delete the ticked runs", enabled: (m) => m.checked.length > 0 },
		ConfirmedAction: {
			description: "Confirm the replay or delete waiting for confirmation. Name it as your target.",
			consequential: true,
			enabled: (m) => m.confirming !== null,
			target: (m) => m.confirming,
		},
	},
})

/**
 * Past and current runs as a table: status, what ran and why it failed, trigger, start time in the
 * person's time zone, duration and cost. Rows link to their run when they have an href.
 */
/** The outcome the chips filter by: all, when the chips are off or none of the runs has it. */
const filterIn = (p: RunHistoryProps, model: RunHistoryModel) => {
	if (p.filters === false || model.filter === "all") return "all"
	return p.runs.some((r) => filterOf(r) === model.filter) ? model.filter : "all"
}
const shownOf = (p: RunHistoryProps, model: RunHistoryModel) => {
	const filter = filterIn(p, model)
	return filter === "all" ? p.runs : p.runs.filter((r) => filterOf(r) === filter)
}

export const RunHistory = /* @__PURE__ */ Html.component({
	name: "RunHistory",
	props: RunHistoryProps,
	model: RunHistoryModel,
	message: RunHistoryMessage,
	events: RunHistoryEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ checked: [], confirming: null, filter: "all" }),
	subscriptions: ($) => [RunHistoryAgent($)],
	update: {
		ClickedRun: ($, { id }) =>
			find($.props, id) === undefined ? $.model : $.emit(RunHistoryEvents.RequestedOpen({ id })),
		ToggledRun: ($, { id, checked }) =>
			$.evolve({ checked: (c) => (checked ? [...c.filter((x) => x !== id), id] : c.filter((x) => x !== id)) }),
		ToggledAll: ($, { checked }) =>
			$.evolve({
				checked: checked ? $.props.runs.filter((r) => $.model.filter === "all" || filterOf(r) === $.model.filter).map((r) => r.id) : [],
			}),
		ClickedReplay: ($, { id, from }) => {
			const run = find($.props, id)
			const next = run === undefined ? { emit: null, confirm: null } : replay($, [run], from)
			return next.emit !== null
				? $.emit(next.emit)
				: next.confirm !== null
					? $.evolve({ confirming: next.confirm })
					: $.model
		},
		ClickedReplayChecked: ($) => {
			const next = replay($, checkedRuns($.model, $.props), "failed")
			return next.emit !== null
				? $.evolve({ checked: [] }).emit(next.emit)
				: next.confirm !== null
					? $.evolve({ confirming: next.confirm })
					: $.model
		},
		ClickedStop: ($, { id }) => {
			const run = find($.props, id)
			return run !== undefined && canStop(run) ? $.emit(RunHistoryEvents.RequestedStop({ id })) : $.model
		},
		ClickedDelete: ($, { id }) => {
			const run = find($.props, id)
			return run !== undefined && canDelete(run)
				? $.evolve({ confirming: { action: "delete", from: "failed", ids: [id] } })
				: $.model
		},
		ClickedDeleteChecked: ($) => {
			const ids = checkedRuns($.model, $.props)
				.filter(canDelete)
				.map((r) => r.id)
			return ids.length === 0 ? $.model : $.evolve({ confirming: { action: "delete", from: "failed", ids } })
		},
		ClickedCancelConfirm: ($) => $.evolve({ confirming: null }),
		ClickedFilter: ($, { filter }) => $.evolve({ filter, checked: [], pages: 0 }),
		// the runs already here draw first; past them, the app loads older ones
		ClickedMore: ($) => {
			const pages = $.model.pages ?? 0
			if (shownOf($.props, $.model).length > (pages + 1) * RUN_PAGE) return $.evolve({ pages: pages + 1 })
			return ($.props.hasMore ?? $.props.more) === true && $.props.loadingMore !== true ? $.emit(RunHistoryEvents.RequestedMore()) : $.model
		},
		ConfirmedAction: ($) => {
			const pending = $.model.confirming
			if (pending === null) return $.model
			const after = $.evolve({ confirming: null, checked: [] })
			return pending.action === "delete"
				? after.emit(RunHistoryEvents.RequestedDelete({ ids: pending.ids }))
				: after.emit(RunHistoryEvents.RequestedReplay({ ids: pending.ids, from: pending.from }))
		},
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const where = { timeZone: p.timeZone, locale: p.locale }
		const selectable = p.selectable === true
		if (p.status === "loading") {
			return SkeletonList(h, { label: t(h, "runs.loadingLabel", { label: p.label.toLowerCase() }), shape: "rows", count: 5 })
		}
		if (p.runs.length === 0) {
			return EmptyState(h, {
				title: p.empty?.title ?? t(h, "runs.noRunsYet"),
				...(p.empty === undefined
					? { hint: t(h, "runs.runsShowHereOnce") }
					: p.empty.hint === undefined
						? {}
						: { hint: p.empty.hint }),
			})
		}
		const counts = { all: p.runs.length, failed: 0, succeeded: 0, active: 0, other: 0 }
		for (const run of p.runs) counts[filterOf(run)]++
		const kinds = (["failed", "succeeded", "active", "other"] as const).filter((f) => counts[f] > 0)
		const filter = filterIn(p, model)
		const shown = shownOf(p, model)
		const drawn = shown.slice(0, ((model.pages ?? 0) + 1) * RUN_PAGE)
		const groups: Array<{ readonly name: string | undefined; readonly runs: Array<RunSummary> }> = []
		for (const run of drawn) {
			const existing = groups.find((g) => g.name === run.group)
			if (existing !== undefined) existing.runs.push(run)
			else groups.push({ name: run.group, runs: [run] })
		}
		const hidden = p.hideColumns ?? []
		const showTrigger = !hidden.includes("trigger")
		const showDuration = !hidden.includes("duration")
		const showCost = !hidden.includes("cost")
		// a history where no run can be acted on draws no actions column, not an empty pinned one
		const showActions = p.runs.some((r) => r.can.length > 0)
		const columnCount = 3 + Number(showActions) + Number(selectable) + Number(showTrigger) + Number(showDuration) + Number(showCost)
		const allChecked = shown.length > 0 && shown.every((r) => model.checked.includes(r.id))
		const confirming = model.confirming
		const confirmRuns = confirming === null ? [] : p.runs.filter((r) => confirming.ids.includes(r.id))
		const row = (run: RunSummary) => {
			const name = `${run.title}, ${formatDateTime(run.startedAt, where)}`
			const menuOnly = canDelete(run) && !canStop(run) && !canReplay(run, "failed")
			return h.tr
				.key(run.id)
				.attrs({
					"aria-current": p.selected === run.id ? "true" : undefined,
					...sx(styles.row, menuOnly && styles.rowMenuOnly, p.selected === run.id && styles.selectedRow),
				})
				.children(
					selectable &&
						h.td.key("select").attrs(sx(styles.td, styles.cellPhone, styles.selectArea)).children(
							h.label.attrs(sx(styles.checkHit)).children(
								h.input
									.attrs({ type: "checkbox", "aria-label": t(h, "runs.selectName", { name }), ...sx(styles.check) })
									.checked(model.checked.includes(run.id))
									.on("change", ({ checked }) => RunHistoryMessage.ToggledRun({ id: run.id, checked })),
							),
						),
					h.td
						.key("status")
						.attrs(sx(styles.td, styles.cellPhone, styles.statusArea))
						.children(
							StatusBadge(h, { tone: run.statusTone ?? statusTone[run.status], label: run.statusLabel ?? statusWords[run.status] }),
						),
					h.td.key("run").attrs(sx(styles.td, styles.cellPhone, styles.runArea)).children(
						h.div.attrs(sx(styles.titleCell)).children(
							h.span.children(
								run.href !== undefined
									? h.a.attrs({ href: run.href, ...sx(styles.titleLink) }).children(run.title)
									: h.button
											.attrs({ type: "button", ...sx(styles.titleLink) })
											.on("click", RunHistoryMessage.ClickedRun({ id: run.id }))
											.children(run.title),
								run.test && h.span.attrs(sx(styles.tag)).children(t(h, "runs.test")),
								run.version !== undefined && h.span.attrs(sx(styles.tag)).children(run.version),
								(run.replayCount ?? 0) > 0 && h.span.attrs(sx(styles.tag)).children(t(h, "runs.replayedReplaycount", { replayCount: run.replayCount })),
							),
							run.reason !== undefined &&
								h.span.attrs(sx(run.status === "failed" ? styles.reason : styles.sub)).children(run.reason),
							refusalOf(run.outcome) !== null && h.span.attrs({ role: "alert", ...sx(styles.reason) }).children(refusalOf(run.outcome)),
							run.onBehalfOf !== undefined && h.span.attrs(sx(styles.sub)).children(t(h, "runs.forName", { name: run.onBehalfOf.name })),
							h.span.attrs(sx(styles.sub, styles.mediumOnly)).children(
								[formatDateTime(run.startedAt, where), showCost && run.cost !== undefined ? formatAmount(run.cost, p.locale) : undefined].filter((x) => x !== undefined).join(" · "),
							),
						),
					),
					showTrigger && h.td.key("trigger").attrs(sx(styles.td, styles.muted, styles.wide)).children(run.trigger ?? ""),
					h.td
						.key("started")
						.attrs(sx(styles.td, styles.muted, styles.cellPhone, styles.cellWide, styles.startedArea))
						.children(h.time.attrs({ datetime: run.startedAt }).children(formatDateTime(run.startedAt, where))),
					showDuration &&
						h.td
							.key("duration")
							.attrs(sx(styles.td, styles.num, styles.wide))
							.children(run.durationMs === undefined ? "" : formatDuration(run.durationMs, p.locale)),
					showCost &&
						h.td
							.key("cost")
							.attrs(sx(styles.td, styles.num, styles.cellPhone, styles.cellWide, styles.costArea))
							.children(run.cost === undefined ? "" : formatAmount(run.cost, p.locale)),
					showActions && h.td.key("actions").attrs(sx(styles.td, styles.actionsCell, p.selected === run.id && styles.actionsSelected, styles.cellPhone, styles.actionsArea)).children(
						h.div.attrs(sx(styles.actions, menuOnly ? styles.actionsEnd : styles.actionsStart)).children(
							canStop(run) &&
								Button(h, { size: "sm" })
									.attrs({ "aria-label": t(h, "runs.stopName", { name }) })
									.on("click", RunHistoryMessage.ClickedStop({ id: run.id }))
									.children(t(h, "runs.stop")),
							canReplay(run, "failed") &&
								Button(h, { size: "sm" })
									.attrs({ "aria-label": t(h, "runs.replayName", { name }) })
									.on("click", RunHistoryMessage.ClickedReplay({ id: run.id, from: "failed" }))
									.children(t(h, "runs.replay")),
							// delete waits behind the row's menu: a red word on every row shouts
							canDelete(run) &&
								Menu(h, {
									key: `more-${run.id}`,
									props: {
										label: t(h, "runs.moreForName", { name }),
										iconOnly: true,
										size: "sm",
										emphasis: "ghost",
										align: "end",
										entries: [{ _tag: "Item", value: "delete", label: t(h, "runs.delete"), tone: "danger" }],
									},
									onEmit: only({
										RequestedPick: () => RunHistoryMessage.ClickedDelete({ id: run.id }),
									}),
								}),
						),
					),
				)
		}
		// Siblings that come and go are keyed, so the table keeps its nodes (and focus) when they do.
		return h.section.attrs({ "aria-label": p.label, ...sx(styles.wrap) }).children(
			p.notice !== undefined && p.notice !== null && h.div.key("notice").children(Callout(h, p.notice, p.notice.text)),
			h.div.key("bar").attrs(sx(styles.bar)).children(
				h.p.attrs({ "aria-hidden": "true", ...sx(styles.label) }).children(p.label),
				selectable &&
					model.checked.length > 0 &&
					// one Tab stop; the arrow keys move between the actions
					Toolbar(h, {
						key: "bulk",
						props: { items: [{ value: "replay" }, { value: "delete" }, { value: "clear" }] },
						view: (toolbar) =>
							toolbar.root(h.div.attrs({ "aria-label": t(h, "runs.selectedRuns"), ...sx(styles.bulk) })).children(
								t(h, "runs.formatSelected", { format: new Intl.NumberFormat(p.locale).format(model.checked.length) }),
								toolbar.button({ element: Button(h, { size: "sm" }), value: "replay" })
									.on("click", RunHistoryMessage.ClickedReplayChecked())
									.children(t(h, "runs.replay")),
								toolbar.button({ element: Button(h, { size: "sm", tone: "danger", emphasis: "outline" }), value: "delete" })
									.on("click", RunHistoryMessage.ClickedDeleteChecked())
									.children(t(h, "runs.delete")),
								toolbar.button({ element: Button(h, { size: "sm", emphasis: "ghost" }), value: "clear" })
									.on("click", RunHistoryMessage.ToggledAll({ checked: false }))
									.children(t(h, "runs.clear")),
							),
					}),
			),
			kinds.length > 1 &&
				p.filters !== false &&
				h.div.key("filters").attrs({ role: "group", "aria-label": t(h, "runs.showRuns"), ...sx(styles.filters) }).children(
					...(["all", ...kinds] as const).map((f) =>
						h.button
							.key(f)
							.attrs({ type: "button", "aria-pressed": filter === f ? "true" : "false", ...sx(styles.filter, filter === f && styles.filterOn) })
							.on("click", RunHistoryMessage.ClickedFilter({ filter: f }))
							.children(t(h, filterWords[f]), h.span.attrs(sx(styles.filterCount)).children(new Intl.NumberFormat(p.locale).format(counts[f]))),
					),
				),
			h.div.key("table").attrs(sx(styles.scroll)).children(
				h.table.attrs(sx(styles.table)).children(
					h.caption.children(VisuallyHidden(h, p.label)),
					h.thead.attrs(sx(styles.body)).children(
						h.tr.attrs(sx(styles.headRow)).children(
							selectable &&
								h.th.key("select").attrs({ scope: "col", ...sx(styles.th) }).children(
									h.label.attrs(sx(styles.checkHit)).children(
										h.input
											.attrs({ type: "checkbox", "aria-label": t(h, "runs.selectAllRuns"), ...sx(styles.check) })
											.checked(allChecked)
											.on("change", ({ checked }) => RunHistoryMessage.ToggledAll({ checked })),
									),
								),
							h.th.key("status").attrs({ scope: "col", ...sx(styles.th, styles.headCell) }).children(t(h, "runs.status")),
							h.th.key("run").attrs({ scope: "col", ...sx(styles.th, styles.headCell) }).children(t(h, "runs.run")),
							showTrigger && h.th.key("trigger").attrs({ scope: "col", ...sx(styles.th, styles.wide) }).children(t(h, "runs.trigger")),
							h.th.key("started").attrs({ scope: "col", ...sx(styles.th, styles.headCellWide) }).children(t(h, "runs.started")),
							showDuration &&
								h.th.key("duration").attrs({ scope: "col", ...sx(styles.th, styles.num, styles.wide) }).children(t(h, "runs.duration")),
							showCost && h.th.key("cost").attrs({ scope: "col", ...sx(styles.th, styles.num, styles.headCellWide) }).children(t(h, "runs.cost")),
							showActions && h.th.key("actions").attrs({ scope: "col", ...sx(styles.th, styles.headCell) }).children(VisuallyHidden(h, "Actions")),
						),
					),
					...groups.map((g, i) =>
						h.tbody
							.key(g.name ?? `group-${i}`)
							.attrs(sx(styles.body))
							.children(
								g.name !== undefined &&
									h.tr.children(
										h.th.attrs({ scope: "rowgroup", colspan: String(columnCount), ...sx(styles.group, styles.groupPhone) }).children(g.name),
									),
								...g.runs.map(row),
							),
					),
				),
			),
			LoadMore(h, { hasMore: drawn.length < shown.length || (p.hasMore ?? p.more), loadingMore: p.loadingMore, onMore: RunHistoryMessage.ClickedMore(), label: t(h, "runs.loadOlderRuns") }),
			ConfirmDialog(h, {
				open: confirming !== null,
				title:
					confirming?.action === "delete" ? t(h, "runs.deleteValue", { value: (confirming.ids.length === 1 ? t(h, "runs.thisRun") : t(h, "runs.lengthRuns", { length: confirming.ids.length })) }) : t(h, "runs.replayValue", { value: (confirming !== null && confirming.ids.length > 1 ? t(h, "runs.lengthRuns", { length: confirming.ids.length }) : t(h, "runs.thisRun")) }),
				description:
					confirming?.action === "delete"
						? `${confirmRuns.map((r) => r.title).join(", ")}. Their history and data are removed and can't be restored.`
						: `${confirmRuns.map((r) => r.title).join(", ")}. Replaying repeats what ${confirming !== null && confirming.ids.length > 1 ? "they" : "it"} did, including messages sent and records written.`,
				confirmLabel: confirming?.action === "delete" ? t(h, "runs.delete") : t(h, "runs.replay"),
				onCancel: RunHistoryMessage.ClickedCancelConfirm(),
				onConfirm: RunHistoryMessage.ConfirmedAction(),
			}),
		)
	},
})

// ---------------------------------------------------------------------------
// RunDetail
// ---------------------------------------------------------------------------


export const RunDetailProps = /* @__PURE__ */ Schema.Struct({
	/** the run's status, trigger, start and duration */
	run: RunSummary,
	/** each step's status, input and output, in order */
	steps: Schema.Array(RunStep),
	/** steps are still arriving */
	streaming: Schema.optional(Schema.Boolean),
	/** the person's time zone (IANA) */
	timeZone: Schema.String,
	/** the locale dates and numbers are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/** the id agents know this run by; `run:<id>` by default */
	agentId: Schema.optional(Schema.String),
})
export type RunDetailProps = typeof RunDetailProps.Type

const RunDetailModel = /* @__PURE__ */ Schema.Struct({ confirming: Pending })
type RunDetailModel = typeof RunDetailModel.Type

const RunDetailMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedReplay: { from: Schema.Literals(["failed", "start"]) },
	PickedReplayFrom: { step: Schema.String },
	ClickedFix: { step: Schema.String },
	ClickedStop: {},
	ClickedCancelConfirm: {},
	ConfirmedReplay: {},
})

export const RunDetailEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** run this run again, from its failed step or from the start, after the person confirmed */
	RequestedReplay: { ids: Schema.Array(Schema.String), from: Schema.Literals(["failed", "start"]) },
	/** run it again from this step, reusing what the steps before it returned */
	RequestedReplayFromStep: { id: Schema.String, step: Schema.String },
	/** the person asked for a failed step's fix: open its setup, reconnect its account */
	RequestedFix: { id: Schema.String, step: Schema.String },
	/** stop the run while it's in progress */
	RequestedStop: { id: Schema.String },
})

const canReplayFromStep = (run: RunSummary, steps: ReadonlyArray<RunStep>, step: string) =>
	!live(run.status) && run.can.includes("replayFromStep") && steps.some((s) => s.id === step)

const stepWords: Record<RunStatus, string> = {
	queued: "queued",
	running: "running",
	succeeded: "done",
	failed: "failed",
	stopped: "stopped",
	refused: "refused",
	skipped: "skipped",
	waiting: "waiting",
}

const toStep = (step: RunStep, locale: string | undefined): Step => {
	const meta = [
		step.durationMs === undefined ? undefined : formatDuration(step.durationMs, locale),
		step.cost === undefined ? undefined : formatAmount(step.cost, locale),
	].filter((m) => m !== undefined)
	const word = step.reused === true ? "reused" : stepWords[step.status]
	const marked =
		step.status === "refused" || step.status === "skipped" || step.reused === true
			? `${step.title} (${word}${step.reason === undefined ? "" : `: ${step.reason}`})`
			: step.status === "failed" && step.reason !== undefined
				? `${step.title}: ${step.reason}`
				: step.title
	let out: Step = {
		id: step.id,
		title: marked,
		status: step.status,
	}
	if (step.input !== undefined) out = { ...out, input: step.input }
	if (step.output !== undefined) out = { ...out, result: step.output }
	if (meta.length > 0) out = { ...out, duration: meta.join(" · ") }
	return out
}

/** Agents read the run and its steps, stop it, and replay it; a replay with side effects needs a person's confirmation. */
const RunDetailAgent = Agent.contract({
	component: "RunDetail",
	message: RunDetailMessage,
	id: (props: RunDetailProps) => props.agentId ?? `run:${props.run.id}`,
	label: (_model: RunDetailModel, props) => `Run: ${props.run.title}`,
	snapshot: {
		schema: Schema.Struct({
			status: Schema.String,
			reason: Schema.NullOr(Schema.String),
			steps: Schema.Array(
				Schema.Struct({ title: Schema.String, status: Schema.String, reason: Schema.NullOr(Schema.String) }),
			),
			streaming: Schema.Boolean,
			confirming: Pending,
		}),
		from: (model, props) => ({
			status: props.run.status,
			reason: props.run.reason ?? null,
			steps: props.steps
				.slice(-20)
				.map((s) => ({ title: s.title.slice(0, 60), status: s.reused === true ? "reused" : s.status, reason: s.reason ?? null })),
			streaming: props.streaming === true,
			confirming: model.confirming,
		}),
	},
	actions: {
		ClickedReplay: {
			description:
				"Replay this run from the failed step or from the start. With side effects this opens a confirmation.",
			enabled: (_m, p) => canReplay(p.run, "failed") || canReplay(p.run, "start"),
			check: (_m, p, msg: { readonly from: "failed" | "start" }) =>
				canReplay(p.run, msg.from)
					? undefined
					: `This run can't be replayed from ${msg.from === "failed" ? "the failed step" : "the start"}.`,
		},
		PickedReplayFrom: {
			description: "Replay this run from a step by id, reusing what the steps before it returned",
			enabled: (_m, p) => !live(p.run.status) && p.run.can.includes("replayFromStep"),
			check: (_m, p, msg: { readonly step: string }) =>
				canReplayFromStep(p.run, p.steps, msg.step) ? undefined : `This run can't be replayed from ${msg.step}.`,
		},
		ClickedFix: {
			description: "Open the fix for a failed step by id",
			enabled: (_m, p) => p.steps.some((s) => s.fix !== undefined),
			check: (_m, p, msg: { readonly step: string }) =>
				p.steps.find((s) => s.id === msg.step)?.fix === undefined ? `${msg.step} has no fix to open.` : undefined,
		},
		ClickedStop: { description: "Stop this run", enabled: (_m, p) => canStop(p.run) },
		ConfirmedReplay: {
			description: "Confirm the replay waiting for confirmation. Name it as your target.",
			consequential: true,
			enabled: (m) => m.confirming !== null,
			target: (m) => m.confirming,
		},
	},
})

/** One run: its facts, then each step as a card (Agent Plan), live while it runs. */
export const RunDetail = /* @__PURE__ */ Html.component({
	name: "RunDetail",
	props: RunDetailProps,
	model: RunDetailModel,
	message: RunDetailMessage,
	events: RunDetailEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ confirming: null }),
	subscriptions: ($) => [RunDetailAgent($)],
	update: {
		ClickedReplay: ($, { from }) => {
			const run = $.props.run
			if (!canReplay(run, from)) return $.model
			return run.sideEffects === true
				? $.evolve({ confirming: { action: "replay", from, ids: [run.id] } })
				: $.emit(RunDetailEvents.RequestedReplay({ ids: [run.id], from }))
		},
		PickedReplayFrom: ($, { step }) => {
			const run = $.props.run
			if (!canReplayFromStep(run, $.props.steps, step)) return $.model
			return run.sideEffects === true
				? $.evolve({ confirming: { action: "replay", from: "failed", ids: [run.id], step } })
				: $.emit(RunDetailEvents.RequestedReplayFromStep({ id: run.id, step }))
		},
		ClickedFix: ($, { step }) =>
			$.props.steps.find((s) => s.id === step)?.fix === undefined ? $.model : $.emit(RunDetailEvents.RequestedFix({ id: $.props.run.id, step })),
		ClickedStop: ($) =>
			canStop($.props.run) ? $.emit(RunDetailEvents.RequestedStop({ id: $.props.run.id })) : $.model,
		ClickedCancelConfirm: ($) => $.evolve({ confirming: null }),
		ConfirmedReplay: ($) => {
			const pending = $.model.confirming
			if (pending === null) return $.model
			return pending.step !== undefined
				? $.evolve({ confirming: null }).emit(RunDetailEvents.RequestedReplayFromStep({ id: $.props.run.id, step: pending.step }))
				: $.evolve({ confirming: null }).emit(RunDetailEvents.RequestedReplay({ ids: pending.ids, from: pending.from }))
		},
	},
	view: (h, model) => {
		const { run, steps } = h.props
		const locale = localeOf(h, h.props.locale)
		const where = { timeZone: timeZoneOf(h, h.props.timeZone), locale }
		const streaming = h.props.streaming === true
		const total = run.cost
		const facts: Array<readonly [string, string]> = [
			...(run.trigger === undefined ? [] : [["Trigger", run.trigger] as const]),
			...(run.onBehalfOf === undefined ? [] : [["For", run.onBehalfOf.name] as const]),
			...(run.durationMs === undefined ? [] : [["Duration", formatDuration(run.durationMs, locale)] as const]),
			...(total === undefined ? [] : [["Cost", formatAmount(total, locale)] as const]),
			...(run.version === undefined ? [] : [["Version", run.version] as const]),
		]
		const reasons = steps.filter((s) => s.reasonHref !== undefined && s.reason !== undefined)
		const failed = steps.filter((s) => (s.status === "failed" || s.status === "refused") && (s.fix !== undefined || s.reason !== undefined) && s.reasonHref === undefined)
		return h.article.attrs({ "aria-label": t(h, "runs.runTitle", { title: run.title }), ...sx(styles.detail) }).children(
			h.header.attrs(sx(styles.head)).children(
				h.h2.attrs(sx(styles.h)).children(run.title),
				run.test && h.span.attrs(sx(styles.tag)).children(t(h, "runs.test")),
				StatusBadge(h, { tone: run.statusTone ?? statusTone[run.status], label: run.statusLabel ?? statusWords[run.status] }),
				canStop(run) && Button(h, { size: "sm" }).on("click", RunDetailMessage.ClickedStop()).children(t(h, "runs.stop")),
				canReplay(run, "failed") &&
					Button(h, { size: "sm" })
						.on("click", RunDetailMessage.ClickedReplay({ from: "failed" }))
						.children(run.status === "failed" ? t(h, "runs.replayFromFailedStep") : t(h, "runs.replay")),
				canReplay(run, "start") &&
					Button(h, { size: "sm", emphasis: "ghost" })
						.on("click", RunDetailMessage.ClickedReplay({ from: "start" }))
						.children(t(h, "runs.replayFromStart")),
				!live(run.status) &&
					run.can.includes("replayFromStep") &&
					steps.length > 1 &&
					Menu(h, {
						key: "replay-from",
						props: {
							label: t(h, "runs.replayFromAStep"),
							size: "sm",
							emphasis: "ghost",
							align: "end",
							entries: [
								{ _tag: "Label", label: t(h, "runs.runAgainFrom") },
								...steps.map((s) => ({ _tag: "Item" as const, value: s.id, label: s.title })),
							],
						},
						onEmit: only({
							RequestedPick: ({ value }) => RunDetailMessage.PickedReplayFrom({ step: value }),
						}),
					}),
			),
			run.reason !== undefined &&
				Callout(h, { tone: run.status === "failed" ? "danger" : "neutral" }, run.reason),
			refusalOf(run.outcome) !== null && Callout(h, { tone: "danger" }, refusalOf(run.outcome) ?? ""),
			h.dl
				.attrs(sx(styles.facts))
				.children(
					h.dt.attrs(sx(styles.dt)).children(t(h, "runs.started")),
					h.dd
						.attrs(sx(styles.dd))
						.children(
							h.time.attrs({ datetime: run.startedAt }).children(formatDateTime(run.startedAt, where, { zone: true })),
						),
					...facts.flatMap(([k, v]) => [h.dt.attrs(sx(styles.dt)).children(k), h.dd.attrs(sx(styles.dd)).children(v)]),
				),
			h.div
				.attrs({ "aria-live": streaming ? "polite" : "off", "aria-busy": streaming ? "true" : "false" })
				.children(
					steps.length === 0
						? streaming
							? SkeletonList(h, { label: t(h, "runs.waitingForTheFirst"), shape: "rows", count: 2 })
							: EmptyState(h, { title: t(h, "runs.noSteps"), hint: t(h, "runs.thisRunEndedBefore") })
						: AgentPlan(h, { steps: steps.map((s) => toStep(s, locale)), label: t(h, "runs.steps") }),
				),
			failed.length > 0 &&
				h.ul.attrs({ "aria-label": t(h, "runs.stepsToFix"), ...sx(styles.problems) }).children(
					...failed.map((s) =>
						h.li.key(s.id).attrs(sx(styles.problem)).children(
							h.span.attrs(sx(styles.problemTitle)).children(s.title),
							s.reason !== undefined && h.span.children(s.reason),
							s.why !== undefined && h.p.attrs(sx(styles.problemWhy)).children(h.strong.children(t(h, "runs.why")), s.why),
							(s.fix !== undefined || canReplayFromStep(run, steps, s.id)) &&
								h.div.attrs(sx(styles.problemActions)).children(
									s.fix !== undefined &&
										Button(h, { size: "sm", tone: "primary" }).on("click", RunDetailMessage.ClickedFix({ step: s.id })).children(s.fix.label),
									canReplayFromStep(run, steps, s.id) &&
										Button(h, { size: "sm" })
											.attrs({ "aria-label": t(h, "runs.replayFromHereTitle", { title: s.title }) })
											.on("click", RunDetailMessage.PickedReplayFrom({ step: s.id }))
											.children(t(h, "runs.replayFromHere")),
								),
						),
					),
				),
			reasons.length > 0 &&
				h.ul
					.attrs({ "aria-label": t(h, "runs.whyStepsDidnT"), ...sx(styles.reasons) })
					.children(
						...reasons.map((s) =>
							h.li
								.key(s.id)
								.children(
									`${s.title}: ${s.reason} `,
									h.a.attrs({ href: s.reasonHref, ...sx(styles.link) }).children(t(h, "runs.openTheSetting")),
								),
						),
					),
			ConfirmDialog(h, {
				open: model.confirming !== null,
				title: model.confirming?.step === undefined ? t(h, "runs.replayThisRun") : t(h, "runs.replayFromValue", { value: (steps.find((s) => s.id === model.confirming?.step)?.title ?? t(h, "runs.thisStep")) }),
				description:
					model.confirming?.step === undefined
						? `${run.title}. Replaying repeats what it did, including messages sent and records written.`
						: `${run.title}. The steps before it keep their results; this step and the ones after it run again, including messages sent and records written.`,
				confirmLabel: t(h, "runs.replay"),
				onCancel: RunDetailMessage.ClickedCancelConfirm(),
				onConfirm: RunDetailMessage.ConfirmedReplay(),
			}),
		)
	},
})
