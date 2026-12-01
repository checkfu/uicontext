import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, space } from "../tokens.stylex.ts"
import type { Tone } from "../variants.ts"
import { Empty, Skeleton } from "./States.ts"
import {
	Amount,
	ConfirmDialog,
	formatAmount,
	formatDateTime,
	formatDuration,
	Notice,
	NoticeView,
	StatusBadge,
	VisuallyHidden,
} from "./Status.ts"
import { type Step, Steps } from "./Steps.ts"

// K-RUNS: run history and run detail. A run is one execution of a routine, automation, agent or
// workflow: its status, what triggered it, when, how long, what it cost, and, in the detail, each
// step. Replay where the product allows; a replay with side effects (it sends, writes or charges
// again) asks a person first, and agents must name the runs they replay.

export const RunStatus = Schema.Literals(["queued", "running", "waiting", "succeeded", "failed", "stopped", "skipped"])
export type RunStatus = typeof RunStatus.Type

export const RunAction = Schema.Literals(["replay", "replayFromStart", "stop", "delete"])
export type RunAction = typeof RunAction.Type

export const RunSummary = Schema.Struct({
	id: Schema.String,
	/** what ran: "Morning digest", "New lead → CRM" */
	title: Schema.String,
	status: RunStatus,
	/** the product's word for the status: "Needs action", "Halted", "Errored" */
	statusLabel: Schema.optional(Schema.String),
	/** why it failed, was skipped or stopped: "Rate limit exceeded", "Stopped by Ada" */
	reason: Schema.optional(Schema.String),
	/** what started it: "Schedule", "Webhook", "Mentioned in #support" */
	trigger: Schema.optional(Schema.String),
	/** who asked, when an agent ran for someone */
	requester: Schema.optional(Schema.String),
	/** ISO 8601 */
	startedAt: Schema.String,
	durationMs: Schema.optional(Schema.Number),
	cost: Schema.optional(Amount),
	/** the version it ran: "v12" */
	version: Schema.optional(Schema.String),
	/** a test run, labelled as such */
	test: Schema.optional(Schema.Boolean),
	replayCount: Schema.optional(Schema.Number),
	/** rows with the same group sit under one heading, in the order they first appear: "Version 12" */
	group: Schema.optional(Schema.String),
	/** the run's own page (its session, task or chat turn); otherwise the row emits RequestedOpen */
	href: Schema.optional(Schema.String),
	/** replaying it repeats outward actions (messages, writes, charges): a person confirms */
	sideEffects: Schema.optional(Schema.Boolean),
	/** what this person may do to this run */
	can: Schema.Array(RunAction),
	/** a refusal for this run, in words */
	refusal: Schema.optional(Schema.String),
})
export type RunSummary = typeof RunSummary.Type

const statusTone: Record<RunStatus, Tone> = {
	queued: "neutral",
	running: "info",
	waiting: "warning",
	succeeded: "success",
	failed: "danger",
	stopped: "neutral",
	skipped: "neutral",
}
const statusWords: Record<RunStatus, string> = {
	queued: "Queued",
	running: "Running",
	waiting: "Waiting for you",
	succeeded: "Succeeded",
	failed: "Failed",
	stopped: "Stopped",
	skipped: "Skipped",
}
const live = (status: RunStatus) => status === "queued" || status === "running" || status === "waiting"

const canReplay = (run: RunSummary, from: "failed" | "start") =>
	!live(run.status) && run.can.includes(from === "failed" ? "replay" : "replayFromStart")
const canStop = (run: RunSummary) => live(run.status) && run.can.includes("stop")
const canDelete = (run: RunSummary) => !live(run.status) && run.can.includes("delete")

const Pending = Schema.NullOr(
	Schema.Struct({
		action: Schema.Literals(["replay", "delete"]),
		from: Schema.Literals(["failed", "start"]),
		ids: Schema.Array(Schema.String),
	}),
)

const styles = stylex.create({
	wrap: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0, containerType: "inline-size" },
	scroll: { overflowX: "auto" },
	// the label and, while runs are ticked, their actions: one row of fixed height, so ticking doesn't move the table
	bar: { display: "flex", alignItems: "center", gap: space.md, minHeight: 28 },
	label: { flexGrow: 1, margin: 0, fontSize: font.sm, fontWeight: 600, color: color.fg, letterSpacing: "-0.01em" },
	// in a narrow container, the trigger and duration columns give way to the actions (both are in the detail)
	wide: { display: { default: null, "@container (max-width: 760px)": "none" } },
	// in a narrow container the actions stay pinned to the end while the other columns scroll
	actionsCell: {
		position: { default: null, "@container (max-width: 760px)": "sticky" },
		insetInlineEnd: 0,
		backgroundColor: { default: null, "@container (max-width: 760px)": color.panel },
	},
	actionsSelected: { backgroundColor: { default: null, "@container (max-width: 760px)": color.selected } },
	table: { width: "100%", borderCollapse: "collapse", fontSize: font.sm, color: color.fg },
	th: {
		paddingInline: space.md,
		paddingBlock: space.sm,
		height: 36,
		textAlign: "start",
		fontSize: font.xs,
		fontWeight: 500,
		color: color.muted,
		whiteSpace: "nowrap",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	group: {
		paddingInline: space.md,
		paddingTop: space.lg,
		paddingBottom: space.xs,
		textAlign: "start",
		fontSize: font.xs,
		fontWeight: 500,
		color: color.muted,
	},
	td: {
		height: 44,
		paddingInline: space.md,
		paddingBlock: space.sm,
		verticalAlign: "middle",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	selectedRow: { backgroundColor: color.selected },
	num: { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: color.faint },
	muted: { color: color.muted, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	titleCell: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 160 },
	titleLink: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		font: "inherit",
		fontWeight: 500,
		textAlign: "start",
		textDecoration: { default: "none", ":hover": "underline" },
		textUnderlineOffset: 2,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: radius.sm,
	},
	sub: { fontSize: font.xs, color: color.faint },
	reason: { fontSize: font.xs, color: color.danger },
	tag: {
		display: "inline-flex",
		alignItems: "center",
		height: 18,
		marginInlineStart: space.sm,
		paddingInline: space.sm,
		borderRadius: radius.full,
		backgroundColor: color.selected,
		fontSize: font.xs,
		fontWeight: 500,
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
	detail: { display: "flex", flexDirection: "column", gap: space.lg, color: color.fg, fontSize: font.base },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
	h: { margin: 0, flexGrow: 1, fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em" },
	facts: {
		display: "grid",
		gridTemplateColumns: "max-content 1fr",
		gap: `${space.sm} ${space.xl}`,
		margin: 0,
		padding: `${space.md} ${space.lg}`,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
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

export const RunHistoryProps = Schema.Struct({
	runs: Schema.Array(RunSummary),
	status: Schema.Literals(["loading", "ready"]),
	/** what the list is of, for screen readers and agents: "Zap history" */
	label: Schema.String,
	/** the person's time zone (IANA) */
	timeZone: Schema.String,
	locale: Schema.optional(Schema.String),
	/** the run whose detail is open */
	selected: Schema.optional(Schema.NullOr(Schema.String)),
	/** checkboxes and bulk replay or delete */
	selectable: Schema.optional(Schema.Boolean),
	/** metadata columns to omit from the history table when the product doesn't show them */
	hideColumns: Schema.optional(Schema.Array(Schema.Literals(["trigger", "duration", "cost"]))),
	/** a bulk outcome or a refusal: "2 of 5 runs couldn't be replayed: the Zap is off." */
	notice: Schema.optional(Schema.NullOr(Notice)),
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.optional(Schema.String) })),
	agentId: Schema.optional(Schema.String),
})
export type RunHistoryProps = typeof RunHistoryProps.Type

const RunHistoryModel = Schema.Struct({ checked: Schema.Array(Schema.String), confirming: Pending })
type RunHistoryModel = typeof RunHistoryModel.Type

const RunHistoryMessage = UiSchema.TaggedEnum({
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
})

export const RunHistoryEvents = UiSchema.TaggedEnum({
	/** a row without an href was opened: show its detail */
	RequestedOpen: { id: Schema.String },
	RequestedReplay: { ids: Schema.Array(Schema.String), from: Schema.Literals(["failed", "start"]) },
	RequestedStop: { id: Schema.String },
	RequestedDelete: { ids: Schema.Array(Schema.String) },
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
export const RunHistory = Html.component({
	name: "RunHistory",
	props: RunHistoryProps,
	model: RunHistoryModel,
	message: RunHistoryMessage,
	events: RunHistoryEvents,
}).make({
	init: () => ({ checked: [], confirming: null }),
	subscriptions: ($) => [RunHistoryAgent($)],
	update: {
		ClickedRun: ($, { id }) =>
			find($.props, id) === undefined ? $.model : $.emit(RunHistoryEvents.RequestedOpen({ id })),
		ToggledRun: ($, { id, checked }) =>
			$.evolve({ checked: (c) => (checked ? [...c.filter((x) => x !== id), id] : c.filter((x) => x !== id)) }),
		ToggledAll: ($, { checked }) => $.evolve({ checked: checked ? $.props.runs.map((r) => r.id) : [] }),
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
		const p = h.props
		const where = { timeZone: p.timeZone, locale: p.locale }
		const selectable = p.selectable === true
		if (p.status === "loading") {
			return Skeleton(h, { label: `Loading ${p.label.toLowerCase()}`, shape: "rows", count: 5 })
		}
		if (p.runs.length === 0) {
			return Empty(h, {
				title: p.empty?.title ?? "No runs yet",
				...(p.empty === undefined
					? { hint: "Runs show here once something starts one." }
					: p.empty.hint === undefined
						? {}
						: { hint: p.empty.hint }),
			})
		}
		const groups: Array<{ readonly name: string | undefined; readonly runs: Array<RunSummary> }> = []
		for (const run of p.runs) {
			const existing = groups.find((g) => g.name === run.group)
			if (existing !== undefined) existing.runs.push(run)
			else groups.push({ name: run.group, runs: [run] })
		}
		const hidden = p.hideColumns ?? []
		const showTrigger = !hidden.includes("trigger")
		const showDuration = !hidden.includes("duration")
		const showCost = !hidden.includes("cost")
		const columnCount = 4 + Number(selectable) + Number(showTrigger) + Number(showDuration) + Number(showCost)
		const allChecked = p.runs.length > 0 && p.runs.every((r) => model.checked.includes(r.id))
		const confirming = model.confirming
		const confirmRuns = confirming === null ? [] : p.runs.filter((r) => confirming.ids.includes(r.id))
		const row = (run: RunSummary) => {
			const name = `${run.title}, ${formatDateTime(run.startedAt, where)}`
			return h.tr
				.key(run.id)
				.attrs({
					"aria-current": p.selected === run.id ? "true" : undefined,
					...sx(p.selected === run.id && styles.selectedRow),
				})
				.children(
					selectable &&
						h.td.key("select").attrs(sx(styles.td)).children(
							h.input
								.attrs({ type: "checkbox", "aria-label": `Select ${name}`, ...sx(styles.check) })
								.checked(model.checked.includes(run.id))
								.on("change", ({ checked }) => RunHistoryMessage.ToggledRun({ id: run.id, checked })),
						),
					h.td
						.key("status")
						.attrs(sx(styles.td))
						.children(
							StatusBadge(h, { tone: statusTone[run.status], label: run.statusLabel ?? statusWords[run.status] }),
						),
					h.td.key("run").attrs(sx(styles.td)).children(
						h.div.attrs(sx(styles.titleCell)).children(
							h.span.children(
								run.href !== undefined
									? h.a.attrs({ href: run.href, ...sx(styles.titleLink) }).children(run.title)
									: h.button
											.attrs({ type: "button", ...sx(styles.titleLink) })
											.on("click", RunHistoryMessage.ClickedRun({ id: run.id }))
											.children(run.title),
								run.test === true && h.span.attrs(sx(styles.tag)).children("Test"),
								run.version !== undefined && h.span.attrs(sx(styles.tag)).children(run.version),
								(run.replayCount ?? 0) > 0 && h.span.attrs(sx(styles.tag)).children(`Replayed ${run.replayCount}×`),
							),
							run.reason !== undefined &&
								h.span.attrs(sx(run.status === "failed" ? styles.reason : styles.sub)).children(run.reason),
							run.refusal !== undefined && h.span.attrs({ role: "alert", ...sx(styles.reason) }).children(run.refusal),
							run.requester !== undefined && h.span.attrs(sx(styles.sub)).children(`For ${run.requester}`),
						),
					),
					showTrigger && h.td.key("trigger").attrs(sx(styles.td, styles.muted, styles.wide)).children(run.trigger ?? ""),
					h.td
						.key("started")
						.attrs(sx(styles.td, styles.muted))
						.children(h.time.attrs({ datetime: run.startedAt }).children(formatDateTime(run.startedAt, where))),
					showDuration &&
						h.td
							.key("duration")
							.attrs(sx(styles.td, styles.num, styles.wide))
							.children(run.durationMs === undefined ? "" : formatDuration(run.durationMs, p.locale)),
					showCost &&
						h.td
							.key("cost")
							.attrs(sx(styles.td, styles.num))
							.children(run.cost === undefined ? "" : formatAmount(run.cost, p.locale)),
					h.td.key("actions").attrs(sx(styles.td, styles.actionsCell, p.selected === run.id && styles.actionsSelected)).children(
						h.div.attrs(sx(styles.actions)).children(
							canStop(run) &&
								Button(h, { size: "sm" })
									.attrs({ "aria-label": `Stop ${name}` })
									.on("click", RunHistoryMessage.ClickedStop({ id: run.id }))
									.children("Stop"),
							canReplay(run, "failed") &&
								Button(h, { size: "sm" })
									.attrs({ "aria-label": `Replay ${name}` })
									.on("click", RunHistoryMessage.ClickedReplay({ id: run.id, from: "failed" }))
									.children("Replay"),
							canDelete(run) &&
								Button(h, { size: "sm", tone: "danger", emphasis: "ghost" })
									.attrs({ "aria-label": `Delete ${name}` })
									.on("click", RunHistoryMessage.ClickedDelete({ id: run.id }))
									.children("Delete"),
						),
					),
				)
		}
		// Siblings that come and go are keyed, so the table keeps its nodes (and focus) when they do.
		return h.section.attrs({ "aria-label": p.label, ...sx(styles.wrap) }).children(
			p.notice !== undefined && p.notice !== null && h.div.key("notice").children(NoticeView(h, p.notice)),
			h.div.key("bar").attrs(sx(styles.bar)).children(
				h.p.attrs({ "aria-hidden": "true", ...sx(styles.label) }).children(p.label),
				selectable &&
					model.checked.length > 0 &&
					h.div.attrs({ role: "toolbar", "aria-label": "Selected runs", ...sx(styles.bulk) }).children(
						`${new Intl.NumberFormat(p.locale).format(model.checked.length)} selected`,
						Button(h, { size: "sm" }).on("click", RunHistoryMessage.ClickedReplayChecked()).children("Replay"),
						Button(h, { size: "sm", tone: "danger", emphasis: "outline" })
							.on("click", RunHistoryMessage.ClickedDeleteChecked())
							.children("Delete"),
						Button(h, { size: "sm", emphasis: "ghost" })
							.on("click", RunHistoryMessage.ToggledAll({ checked: false }))
							.children("Clear"),
					),
			),
			h.div.key("table").attrs(sx(styles.scroll)).children(
				h.table.attrs(sx(styles.table)).children(
					h.caption.children(VisuallyHidden(h, p.label)),
					h.thead.children(
						h.tr.children(
							selectable &&
								h.th.key("select").attrs({ scope: "col", ...sx(styles.th) }).children(
									h.input
										.attrs({ type: "checkbox", "aria-label": "Select all runs", ...sx(styles.check) })
										.checked(allChecked)
										.on("change", ({ checked }) => RunHistoryMessage.ToggledAll({ checked })),
								),
							h.th.key("status").attrs({ scope: "col", ...sx(styles.th) }).children("Status"),
							h.th.key("run").attrs({ scope: "col", ...sx(styles.th) }).children("Run"),
							showTrigger && h.th.key("trigger").attrs({ scope: "col", ...sx(styles.th, styles.wide) }).children("Trigger"),
							h.th.key("started").attrs({ scope: "col", ...sx(styles.th) }).children("Started"),
							showDuration &&
								h.th.key("duration").attrs({ scope: "col", ...sx(styles.th, styles.num, styles.wide) }).children("Duration"),
							showCost && h.th.key("cost").attrs({ scope: "col", ...sx(styles.th, styles.num) }).children("Cost"),
							h.th.key("actions").attrs({ scope: "col", ...sx(styles.th) }).children(VisuallyHidden(h, "Actions")),
						),
					),
					...groups.map((g, i) =>
						h.tbody
							.key(g.name ?? `group-${i}`)
							.children(
								g.name !== undefined &&
									h.tr.children(
										h.th.attrs({ scope: "rowgroup", colspan: String(columnCount), ...sx(styles.group) }).children(g.name),
									),
								...g.runs.map(row),
							),
					),
				),
			),
			ConfirmDialog(h, {
				open: confirming !== null,
				title:
					confirming?.action === "delete"
						? `Delete ${confirming.ids.length === 1 ? "this run" : `${confirming.ids.length} runs`}?`
						: `Replay ${confirming !== null && confirming.ids.length > 1 ? `${confirming.ids.length} runs` : "this run"}?`,
				description:
					confirming?.action === "delete"
						? `${confirmRuns.map((r) => r.title).join(", ")}. Their history and data are removed and can't be restored.`
						: `${confirmRuns.map((r) => r.title).join(", ")}. Replaying repeats what ${confirming !== null && confirming.ids.length > 1 ? "they" : "it"} did, including messages sent and records written.`,
				confirmLabel: confirming?.action === "delete" ? "Delete" : "Replay",
				onCancel: RunHistoryMessage.ClickedCancelConfirm(),
				onConfirm: RunHistoryMessage.ConfirmedAction(),
			}),
		)
	},
})

// ---------------------------------------------------------------------------
// RunDetail
// ---------------------------------------------------------------------------

export const RunStep = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	status: Schema.Literals(["running", "succeeded", "failed", "refused", "skipped", "waiting", "reused"]),
	/** why it failed, was refused or skipped; the link opens the setting that would allow it */
	reason: Schema.optional(Schema.String),
	reasonHref: Schema.optional(Schema.String),
	durationMs: Schema.optional(Schema.Number),
	cost: Schema.optional(Amount),
	/** already formatted, often JSON */
	input: Schema.optional(Schema.String),
	output: Schema.optional(Schema.String),
})
export type RunStep = typeof RunStep.Type

export const RunDetailProps = Schema.Struct({
	run: RunSummary,
	steps: Schema.Array(RunStep),
	/** steps are still arriving */
	streaming: Schema.optional(Schema.Boolean),
	timeZone: Schema.String,
	locale: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
})
export type RunDetailProps = typeof RunDetailProps.Type

const RunDetailModel = Schema.Struct({ confirming: Pending })
type RunDetailModel = typeof RunDetailModel.Type

const RunDetailMessage = UiSchema.TaggedEnum({
	ClickedReplay: { from: Schema.Literals(["failed", "start"]) },
	ClickedStop: {},
	ClickedCancelConfirm: {},
	ConfirmedReplay: {},
})

export const RunDetailEvents = UiSchema.TaggedEnum({
	RequestedReplay: { ids: Schema.Array(Schema.String), from: Schema.Literals(["failed", "start"]) },
	RequestedStop: { id: Schema.String },
})

const stepWords: Record<RunStep["status"], string> = {
	running: "running",
	succeeded: "done",
	failed: "failed",
	refused: "refused",
	skipped: "skipped",
	waiting: "waiting",
	reused: "reused",
}

const toStep = (step: RunStep, locale: string | undefined): Step => {
	const meta = [
		step.durationMs === undefined ? undefined : formatDuration(step.durationMs, locale),
		step.cost === undefined ? undefined : formatAmount(step.cost, locale),
	].filter((m) => m !== undefined)
	const marked =
		step.status === "refused" || step.status === "skipped" || step.status === "reused"
			? `${step.title} (${stepWords[step.status]}${step.reason === undefined ? "" : `: ${step.reason}`})`
			: step.status === "failed" && step.reason !== undefined
				? `${step.title}: ${step.reason}`
				: step.title
	let out: Step = {
		id: step.id,
		title: marked,
		status:
			step.status === "succeeded" || step.status === "skipped" || step.status === "reused"
				? "done"
				: step.status === "refused"
					? "failed"
					: step.status,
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
				.map((s) => ({ title: s.title.slice(0, 60), status: s.status, reason: s.reason ?? null })),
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
		ClickedStop: { description: "Stop this run", enabled: (_m, p) => canStop(p.run) },
		ConfirmedReplay: {
			description: "Confirm the replay waiting for confirmation. Name it as your target.",
			consequential: true,
			enabled: (m) => m.confirming !== null,
			target: (m) => m.confirming,
		},
	},
})

/** One run: its facts, then each step as a card (K-STEPS), live while it runs. */
export const RunDetail = Html.component({
	name: "RunDetail",
	props: RunDetailProps,
	model: RunDetailModel,
	message: RunDetailMessage,
	events: RunDetailEvents,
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
		ClickedStop: ($) =>
			canStop($.props.run) ? $.emit(RunDetailEvents.RequestedStop({ id: $.props.run.id })) : $.model,
		ClickedCancelConfirm: ($) => $.evolve({ confirming: null }),
		ConfirmedReplay: ($) => {
			const pending = $.model.confirming
			return pending === null
				? $.model
				: $.evolve({ confirming: null }).emit(RunDetailEvents.RequestedReplay({ ids: pending.ids, from: pending.from }))
		},
	},
	view: (h, model) => {
		const { run, steps, locale } = h.props
		const where = { timeZone: h.props.timeZone, locale }
		const streaming = h.props.streaming === true
		const total = run.cost
		const facts: Array<readonly [string, string]> = [
			...(run.trigger === undefined ? [] : [["Trigger", run.trigger] as const]),
			...(run.requester === undefined ? [] : [["For", run.requester] as const]),
			...(run.durationMs === undefined ? [] : [["Duration", formatDuration(run.durationMs, locale)] as const]),
			...(total === undefined ? [] : [["Cost", formatAmount(total, locale)] as const]),
			...(run.version === undefined ? [] : [["Version", run.version] as const]),
		]
		const reasons = steps.filter((s) => s.reasonHref !== undefined && s.reason !== undefined)
		return h.article.attrs({ "aria-label": `Run: ${run.title}`, ...sx(styles.detail) }).children(
			h.header.attrs(sx(styles.head)).children(
				h.h2.attrs(sx(styles.h)).children(run.title),
				run.test === true && h.span.attrs(sx(styles.tag)).children("Test"),
				StatusBadge(h, { tone: statusTone[run.status], label: run.statusLabel ?? statusWords[run.status] }),
				canStop(run) && Button(h, { size: "sm" }).on("click", RunDetailMessage.ClickedStop()).children("Stop"),
				canReplay(run, "failed") &&
					Button(h, { size: "sm" })
						.on("click", RunDetailMessage.ClickedReplay({ from: "failed" }))
						.children(run.status === "failed" ? "Replay from failed step" : "Replay"),
				canReplay(run, "start") &&
					Button(h, { size: "sm", emphasis: "ghost" })
						.on("click", RunDetailMessage.ClickedReplay({ from: "start" }))
						.children("Replay from start"),
			),
			run.reason !== undefined &&
				NoticeView(h, { tone: run.status === "failed" ? "danger" : "neutral", text: run.reason }),
			run.refusal !== undefined && NoticeView(h, { tone: "danger", text: run.refusal }),
			h.dl
				.attrs(sx(styles.facts))
				.children(
					h.dt.attrs(sx(styles.dt)).children("Started"),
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
							? Skeleton(h, { label: "Waiting for the first step", shape: "rows", count: 2 })
							: Empty(h, { title: "No steps", hint: "This run ended before it did anything." })
						: Steps(h, { steps: steps.map((s) => toStep(s, locale)), label: "Steps" }),
				),
			reasons.length > 0 &&
				h.ul
					.attrs({ "aria-label": "Why steps didn't run", ...sx(styles.reasons) })
					.children(
						...reasons.map((s) =>
							h.li
								.key(s.id)
								.children(
									`${s.title}: ${s.reason} `,
									h.a.attrs({ href: s.reasonHref, ...sx(styles.link) }).children("Open the setting"),
								),
						),
					),
			ConfirmDialog(h, {
				open: model.confirming !== null,
				title: "Replay this run?",
				description: `${run.title}. Replaying repeats what it did, including messages sent and records written.`,
				confirmLabel: "Replay",
				onCancel: RunDetailMessage.ClickedCancelConfirm(),
				onConfirm: RunDetailMessage.ConfirmedReplay(),
			}),
		)
	},
})
