import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { BarList } from "../../../../BarList.ts"
import { Button } from "../../../../Button.ts"
import { field } from "../../../../FormControls.ts"
import { RadioGroup } from "../../../../RadioGroup.ts"
import { RunDetail, RunHistory, type RunSummary } from "../../../../Runs.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"

import { UsageMeter } from "../../../../Usage.ts"
import { Chart } from "../../../../charts/Chart.ts"
import { Stat } from "../../../../charts/Stat.ts"
import { Input } from "../../../../FormControls.ts"
import { matchesAll, queryWords } from "../../../../domain/TextSearch.ts"
import { type RunDay, runTotals } from "../../../../domain/Run.ts"
import { daysCsv, runSeries, USAGE_DAYS, usageDays, type UsageFile, usageFiles, workflowsCsv } from "../../usageReport.ts"
import { Sheet } from "../../../../Sheet.ts"
import { Tabs } from "../../../../Tabs.ts"
import { Switch } from "../../../../Switch.ts"
import { sx, liveRegion, visuallyHidden } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { timeZone } from "../../../shared/clock.ts"
import { frame, PageBar, FrameIcon } from "../../../../AppFrame.ts"
import { ConnectionsTag, findStep, type HistoryEntry, needsLook, RunSettings, RunsTag, SettingsTag, type TaskUsage, WorkflowsTag } from "../../domain/Workflow.ts"
import { GetRun } from "../../queries/GetRun.ts"
import { GetAssistant } from "../../queries/GetAssistant.ts"
import { RunFix } from "../../components/RunFix.ts"
import { AnswerFix, SetRunPolicy } from "../../writes.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { GetUsage } from "../../queries/GetUsage.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { ListHistory } from "../../queries/ListHistory.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { HistoryRange, HistoryStatus, SIDEBAR, stepRoute, workflowHref, WorkflowRoute } from "../../routes.ts"
import { Workflows, WorkflowsLive } from "../../services/Workflows.ts"
import { Callout } from "../../../../Callout.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/history`: every workflow's runs, newest first, filtered by outcome, workflow and how far back,
// with the filters in the URL so a link shows the same runs. The open run sits beside the list with
// each step's input and output, and a failed step says what happened and why, with its fix and
// Replay from here. Runs replay one at a time or ticked together. Autoreplay and who hears about a
// failure are workspace settings; the Task usage tab says what the month's runs cost.

const Replay = Schema.Struct({ workflow: Schema.String, run: Schema.String })
/** Runs grouped by their workflow, in the order each workflow first appears. */
const byWorkflowOf = (runs: ReadonlyArray<typeof Replay.Type>) =>
	[...new Set(runs.map((r) => r.workflow))].map((workflow) => ({ workflow, runs: runs.filter((r) => r.workflow === workflow).map((r) => r.run) }))

export const HistoryPageMessage = UiSchema.TaggedEnum({
	PickedStatus: { status: Schema.String },
	PickedWorkflow: { workflow: Schema.String },
	PickedRange: { range: Schema.String },
	ClickedClearFilters: {},
	PickedTab: { tab: Schema.Literals(["runs", "usage"]) },
	OpenedRun: { id: Schema.String },
	RequestedReplay: { ids: Schema.Array(Schema.String), from: Schema.Literals(["failed", "start"]) },
	RequestedReplayFromStep: { run: Schema.String, step: Schema.String },
	RequestedFix: { run: Schema.String, step: Schema.String },
	RequestedDeleteRuns: { ids: Schema.Array(Schema.String) },
	AnsweredFix: { fix: Schema.String, run: Schema.String, answer: Schema.Literals(["accept", "dismiss"]) },
	ClickedWatch: {},
	SettledFix: { workflow: Schema.String, run: Schema.NullOr(Schema.String) },
	ToggledAutoreplay: { on: Schema.Boolean },
	ClickedNotifications: {},
	ClosedNotifications: {},
	PickedNotify: { notify: Schema.String },
	ToggledChatAlerts: { on: Schema.Boolean },
	RequestedMoreRuns: {},
	TypedSearch: { q: Schema.String },
	ClickedDownload: { file: Schema.Literals(["days", "workflows"]) },
	ClickedRetry: {},
	SucceededReplay: { workflow: Schema.String, run: Schema.NullOr(Schema.String), count: Schema.Number },
	SucceededReconnect: { app: Schema.String },
	SucceededUpdateSettings: { settings: RunSettings },
	SucceededDeleteRuns: { count: Schema.Number },
})
type HistoryPageMessage = typeof HistoryPageMessage.Type

export class ReplayHistory extends Command.Service<ReplayHistory>()("automation-builder/ReplayHistory", {
	args: { runs: Schema.Array(Replay), from: Schema.Literals(["failed", "start"]), at: Schema.String },
	success: HistoryPageMessage,
	invalidates: () => [RunsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ runs, from, at }) => {
		const byWorkflow = byWorkflowOf(runs)
		return Effect.forEach(byWorkflow, ({ workflow, runs: ids }) => Effect.map(workflows.replay(workflow, ids, from, at), (made) => made.map((r) => ({ workflow, run: r.id })))).pipe(
			Effect.orDie,
			Effect.map((made) => {
				const first = made.flat()[0]
				return HistoryPageMessage.SucceededReplay({ workflow: first?.workflow ?? "", run: first?.run ?? null, count: runs.length })
			}),
		)
	}))
}

export class ReplayHistoryFromStep extends Command.Service<ReplayHistoryFromStep>()("automation-builder/ReplayHistoryFromStep", {
	args: { workflow: Schema.String, run: Schema.String, step: Schema.String, at: Schema.String },
	success: HistoryPageMessage,
	invalidates: () => [RunsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ workflow, run, step, at }) =>
		workflows.replayFromStep(workflow, run, step, at).pipe(Effect.orDie, Effect.map((made) => HistoryPageMessage.SucceededReplay({ workflow, run: made.id, count: 1 })))))
}

export class ReconnectAccount extends Command.Service<ReconnectAccount>()("automation-builder/ReconnectAccount", {
	args: { app: Schema.String, account: Schema.String },
	success: HistoryPageMessage,
	invalidates: () => [ConnectionsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ app, account }) =>
		Effect.as(workflows.connect(app, account), HistoryPageMessage.SucceededReconnect({ app }))))
}

export class UpdateSettings extends Command.Service<UpdateSettings>()("automation-builder/UpdateSettings", {
	args: { change: Schema.Struct({ autoreplay: Schema.optional(Schema.Boolean), notify: Schema.optional(Schema.Literals(["each", "daily", "off"])), chatAlerts: Schema.optional(Schema.Boolean) }) },
	success: HistoryPageMessage,
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ change }) =>
		Effect.map(workflows.updateSettings({
			...(change.autoreplay === undefined ? {} : { autoreplay: change.autoreplay }),
			...(change.notify === undefined ? {} : { notify: change.notify }),
			...(change.chatAlerts === undefined ? {} : { chatAlerts: change.chatAlerts }),
		}), (settings) => HistoryPageMessage.SucceededUpdateSettings({ settings }))))
}

export class DeleteHistoryRuns extends Command.Service<DeleteHistoryRuns>()("automation-builder/DeleteHistoryRuns", {
	args: { runs: Schema.Array(Replay) },
	success: HistoryPageMessage,
	invalidates: () => [RunsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ runs }) =>
		Effect.forEach(byWorkflowOf(runs), ({ workflow, runs: ids }) => workflows.deleteRuns(workflow, ids))
			.pipe(Effect.as(HistoryPageMessage.SucceededDeleteRuns({ count: runs.length })))))
}

/** Hands a CSV file to the browser as a download. */
const DownloadCsv = Command.make("automation-builder/DownloadCsv", { args: { name: Schema.String, text: Schema.String } }, ({ name, text }) =>
	HtmlFiles.download(new File([text], name, { type: "text/csv" })).pipe(Effect.as(Component.noop)))

const stacked = "@container (max-width: 960px)"
const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	tabs: { paddingInline: { default: space.xl, [narrow]: space.lg } },
	page: { flexGrow: 1, minHeight: 0, gap: 0 },
	panel: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	filters: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, paddingBlock: space.md, paddingInline: { default: space.xl, [narrow]: space.lg },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	select: { width: { default: "auto", [narrow]: "100%" }, minWidth: { default: "10rem", [narrow]: 0 }, maxWidth: { default: "16rem", [narrow]: "none" }, flexGrow: { default: 0, [narrow]: 1 }, height: density.control, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
	spacer: { flexGrow: 1 },
	chips: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, paddingTop: space.sm, paddingInline: { default: space.xl, [narrow]: space.lg } },
	chip: { display: "inline-flex", alignItems: "center", gap: space.xs, height: `calc(${density.control} - 4px)`, paddingInlineStart: space.md, paddingInlineEnd: space.xs, borderRadius: corner.pill,
		backgroundColor: color.selected, fontSize: font.sm, maxWidth: "100%", minWidth: 0 },
	chipText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	chipX: { display: "grid", placeItems: "center", flexShrink: 0, width: `calc(${density.control} - 8px)`, height: `calc(${density.control} - 8px)`, padding: 0, borderWidth: 0, borderRadius: corner.pill, backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, cursor: "pointer", fontSize: font.base,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut },
	clear: { padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, cursor: "pointer",
		textDecoration: "underline", textUnderlineOffset: 3, textDecorationColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, minHeight: `calc(${density.control} - 4px)`,
		transitionProperty: "text-decoration-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)` },
	split: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) minmax(20rem, 26rem)", [stacked]: "minmax(0, 1fr)" },
		flexGrow: 1, minHeight: 0, overflowY: { default: "hidden", [stacked]: "auto" }, overscrollBehavior: "contain" },
	list: { display: "grid", alignContent: "start", gap: space.md, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: { default: space.xl, [narrow]: space.lg } },
	detail: { display: "grid", alignContent: "start", gap: space.md, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: { default: space.xl, [narrow]: space.lg },
		borderInlineStartWidth: { default: 1, [stacked]: 0 }, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
		borderBlockStartWidth: { default: 0, [stacked]: 1 }, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	detailHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, fontSize: font.sm },
	// on a narrow page the list and the open run take turns
	away: { display: { default: "grid", [stacked]: "none" } },
	back: { display: { default: "none", [stacked]: "inline" } },
	link: { color: color.fg, fontWeight: weight.medium, textUnderlineOffset: 3, textDecorationColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		transitionProperty: "text-decoration-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)` },
	none: { margin: 0, color: color.muted, fontSize: font.sm },
	autoreplay: { display: "flex", alignItems: "center", gap: space.sm },
	search: { flexBasis: { default: "16rem", [narrow]: "100%" }, flexGrow: { default: 0, [narrow]: 1 }, minWidth: 0, height: density.control, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
	cardHead: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	cardTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	stats: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))", gap: space.md },
	usage: { width: "100%", maxWidth: 880, marginInline: "auto", display: "grid", gap: space.xl, padding: { default: space.xl, [narrow]: space.lg } },
	card: { display: "grid", gap: space.md, padding: space.xl, borderRadius: corner.card, backgroundColor: color.panel, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	stack: { display: "grid", gap: space.xl },
	settingNote: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: 1.5 },
	label: { display: { default: "inline", [narrow]: "none" } },
})

const HistoryPageProps = Schema.Struct({
	search: Schema.Struct({
		status: Schema.optional(HistoryStatus),
		workflow: Schema.optional(Schema.String),
		range: Schema.optional(HistoryRange),
		run: Schema.optional(Schema.String),
		tab: Schema.optional(Schema.Literals(["runs", "usage"])),
		q: Schema.optional(Schema.String),
	}),
	now: Schema.String,
})
type HistoryPageProps = typeof HistoryPageProps.Type
const HistoryPageModel = Schema.Struct({
	busy: Schema.Boolean, notice: Schema.NullOr(Schema.String), notifications: Schema.Boolean,
	/** how many of the matching runs the list shows; Load older runs adds a page */
	limit: Schema.Number,
})
type HistoryPageModel = typeof HistoryPageModel.Type

const statusWords: Record<HistoryStatus, string> = { failed: "Failed", succeeded: "Succeeded", filtered: "Filtered", test: "Tests" }
const rangeWords: Record<HistoryRange, string> = { day: "Past 24 hours", week: "Past 7 days", month: "Past 30 days" }
const rangeMs: Record<HistoryRange, number> = { day: 86_400_000, week: 7 * 86_400_000, month: 30 * 86_400_000 }

const HistoryPageAgent = Agent.contract({
	component: "HistoryPage",
	message: HistoryPageMessage,
	id: () => "run-history",
	label: () => "Run history",
	snapshot: {
		schema: Schema.Struct({ status: Schema.NullOr(Schema.String), workflow: Schema.NullOr(Schema.String), range: Schema.NullOr(Schema.String), run: Schema.NullOr(Schema.String), busy: Schema.Boolean }),
		from: (model: HistoryPageModel, props: HistoryPageProps) => ({
			status: props.search.status ?? null, workflow: props.search.workflow ?? null, range: props.search.range ?? null, run: props.search.run ?? null, busy: model.busy,
		}),
	},
	actions: {
		PickedStatus: { description: "Show runs with one outcome: failed, succeeded, filtered or test; empty for all" },
		AnsweredFix: { description: "Accept or dismiss the assistant's fix for the open failed run, by fix and run id" },
		ClickedWatch: { description: "Have the assistant explain the open run's workflow's failed runs and propose fixes" },
		PickedWorkflow: { description: "Show one workflow's runs, by id; empty for all" },
		TypedSearch: { description: "Find runs whose title, failure, trigger or data has these words; empty for all" },
		ClickedDownload: { description: "Download the usage as CSV: days (runs by day) or workflows (tasks by workflow)" },
		PickedRange: { description: "Show runs from the past day, week or month; empty for all time" },
		ClickedClearFilters: { description: "Show every run" },
		PickedTab: { description: "Show the runs or this month's task usage" },
		OpenedRun: { description: "Open a run beside the list, by id" },
		RequestedReplayFromStep: { description: "Replay a run from one of its steps, by run and step id" },
		ToggledAutoreplay: { description: "Turn autoreplay on or off for the workspace" },
	},
})

/** Whether a run passes the history's filters. */
export const shownBy = (search: HistoryPageProps["search"], now: string) => (entry: HistoryEntry) => {
	const r = entry.run
	if (search.workflow !== undefined && entry.workflow !== search.workflow) return false
	if (search.q !== undefined && !matchesAll(queryWords(search.q), r.title, r.reason ?? "", r.trigger ?? "", r.statusLabel ?? "", entry.data ?? "")) return false
	if (search.range !== undefined && Date.parse(now) - Date.parse(r.startedAt) > rangeMs[search.range]) return false
	switch (search.status) {
		case undefined: return true
		// failed runs still waiting: the count beside "Failed runs" in the sidebar
		case "failed": return needsLook(r)
		case "succeeded": return r.status === "succeeded" && r.test !== true
		case "filtered": return r.status === "skipped"
		case "test": return r.test === true
	}
}

const go = (search: HistoryPageProps["search"]) => Router.push(WorkflowRoute, WorkflowRoute.History({ search })).pipe(Command.asNoop)
/** The search with one key set, or removed when the value is empty; a filter change closes the open run. */
const withSearch = (search: HistoryPageProps["search"], key: "status" | "workflow" | "range" | "q", value: string | undefined): HistoryPageProps["search"] => {
	const { run: _run, [key]: _old, ...rest } = search
	return value === undefined || value === "" ? rest : { ...rest, [key]: value }
}
const plural = (n: number, one: string, many: string, locale = "en-US") => `${formatNumber(n, locale)} ${n === 1 ? one : many}`
const PAGE = 25

export const HistoryPageNoDeps = Html.component({
	name: "HistoryPage",
	props: HistoryPageProps,
	model: HistoryPageModel,
	message: HistoryPageMessage,
	reads: { locale: localeSource },
	queries: {
		history: { query: ListHistory, args: () => ({}) },
		workflows: { query: ListWorkflows, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
		usage: { query: GetUsage, args: ({ props }) => (props.search.tab === "usage" ? {} : undefined) },
		run: { query: GetRun, args: ({ props, queries }) => {
			if (!AsyncResult.isSuccess(queries.history)) return undefined
			const shown = queries.history.value.filter(shownBy(props.search, props.now))
			const entry = shown.find((e) => e.run.id === props.search.run) ?? queries.history.value.find((e) => e.run.id === props.search.run) ?? shown[0]
			return entry === undefined ? undefined : { id: entry.workflow, run: entry.run.id }
		} },
		workflow: { query: GetWorkflow, args: ({ queries }) => (AsyncResult.isSuccess(queries.run) && queries.run.value !== null
			? { id: queries.run.value.run.id.replace(/^run-(.+)-\d+$/u, "$1") } : undefined) },
		assistant: { query: GetAssistant, args: ({ queries }) => (AsyncResult.isSuccess(queries.workflow) ? { id: queries.workflow.value.id } : undefined) },
	},
	restore: (model) => ({ ...model, busy: false, notifications: false }),
}).make({
	init: () => ({ busy: false, notice: null, notifications: false, limit: PAGE }),
	subscriptions: ($) => [HistoryPageAgent($)],
	update: ($, message: HistoryPageMessage) => {
		const { search, now } = $.props
		const entries = AsyncResult.getOrElse($.queries.history, () => [] as ReadonlyArray<HistoryEntry>)
		const pairs = (ids: ReadonlyArray<string>) => ids.flatMap((id) => {
			const entry = entries.find((e) => e.run.id === id)
			return entry === undefined ? [] : [{ workflow: entry.workflow, run: id }]
		})
		switch (message._tag) {
			case "PickedStatus": return $.run(go(withSearch(search, "status", message.status)))
			case "PickedWorkflow": return $.run(go(withSearch(search, "workflow", message.workflow)))
			case "PickedRange": return $.run(go(withSearch(search, "range", message.range)))
			case "ClickedClearFilters": return $.run(go(search.tab === undefined ? {} : { tab: search.tab }))
			case "PickedTab": return $.run(go(message.tab === "runs" ? {} : { tab: message.tab }))
			case "OpenedRun": return $.run(go({ ...search, run: message.id }))
			case "RequestedReplay":
				return $.model.busy ? $.model : $.evolve({ busy: true, notice: null }).run(ReplayHistory.make({ runs: pairs(message.ids), from: message.from, at: now }).pipe(Command.afterRefetch("3 seconds")))
			case "RequestedReplayFromStep": {
				const [pair] = pairs([message.run])
				return pair === undefined || $.model.busy ? $.model
					: $.evolve({ busy: true, notice: null }).run(ReplayHistoryFromStep.make({ ...pair, step: message.step, at: now }).pipe(Command.afterRefetch("3 seconds")))
			}
			case "RequestedFix": {
				// an expired account is fixed here; anything else in the step's setup
				const record = AsyncResult.isSuccess($.queries.run) ? $.queries.run.value : null
				const workflow = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value : undefined
				const step = workflow === undefined ? undefined : findStep(workflow.steps, message.step)
				const failed = record?.run.id === message.run ? record.steps.find((s) => s.id === message.step) : undefined
				if (workflow === undefined || step === undefined) return $.model
				return step.account !== null && failed?.fix?.label.startsWith("Reconnect") === true
					? $.evolve({ notice: null }).run(ReconnectAccount.make({ app: step.app, account: step.account }).pipe(Command.afterRefetch("3 seconds")))
					: $.run(Router.push(WorkflowRoute, stepRoute(workflow.id, step.id)).pipe(Command.asNoop))
			}
			case "AnsweredFix": {
				const workflow = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value.id : null
				return workflow === null || $.model.busy ? $.model : $.evolve({ busy: true, notice: null }).run(AnswerFix.make({ id: workflow, fix: message.fix, answer: message.answer, run: message.run, at: now }).pipe(
					Command.match({ onSuccess: (answered) => HistoryPageMessage.SettledFix({ workflow, run: answered.run }), onFailure: () => HistoryPageMessage.SettledFix({ workflow, run: null }) }),
				))
			}
			case "ClickedWatch": {
				const workflow = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value : null
				return workflow === null || workflow.policy.watch === true ? $.model : $.run(SetRunPolicy.make({ id: workflow.id, policy: { ...workflow.policy, watch: true } }).pipe(
					Command.match({ onSuccess: () => HistoryPageMessage.SettledFix({ workflow: workflow.id, run: null }), onFailure: () => HistoryPageMessage.ClickedRetry() }),
				))
			}
			case "SettledFix":
				return message.run === null ? $.evolve({ busy: false })
					: $.evolve({ busy: false, notice: "Replayed. The new run is open." }).run(go({ ...(search.tab === undefined ? {} : { tab: search.tab }), run: message.run }))
			case "RequestedDeleteRuns":
				return $.run(DeleteHistoryRuns.make({ runs: pairs(message.ids) }).pipe(Command.afterRefetch("3 seconds")))
			case "ToggledAutoreplay":
				return $.run(UpdateSettings.make({ change: { autoreplay: message.on } }).pipe(Command.afterRefetch("3 seconds")))
			case "ClickedNotifications": return $.evolve({ notifications: true })
			case "ClosedNotifications": return $.evolve({ notifications: false })
			case "RequestedMoreRuns": return $.evolve({ limit: (n) => n + PAGE })
			// each letter replaces the search, so Back leaves the history rather than walking the word
			case "TypedSearch": return $.run(Router.replace(WorkflowRoute, WorkflowRoute.History({ search: withSearch(search, "q", message.q.trim() === "" ? undefined : message.q) })).pipe(Command.asNoop))
			case "ClickedDownload": {
				const usage = AsyncResult.isSuccess($.queries.usage) ? $.queries.usage.value : null
				const text = message.file === "days" ? daysCsv(usageDays(entries, now)) : usage === null ? null : workflowsCsv(usage)
				return text === null ? $.model : $.run(DownloadCsv.make({ name: usageFiles[message.file], text }))
			}
			case "ClickedRetry": return $.run(ReloadWorkflows.make())
			case "PickedNotify":
				return message.notify === "each" || message.notify === "daily" || message.notify === "off"
					? $.run(UpdateSettings.make({ change: { notify: message.notify } }).pipe(Command.afterRefetch("3 seconds"))) : $.model
			case "ToggledChatAlerts":
				return $.run(UpdateSettings.make({ change: { chatAlerts: message.on } }).pipe(Command.afterRefetch("3 seconds")))
			case "SucceededReplay": {
				const step = $.evolve({ busy: false, notice: message.count > 1 ? `Replayed ${plural(message.count, "run", "runs", localeOf($, undefined) ?? "en-US")}. The newest is open.` : "Replayed. The new run is open." })
				// the new run may not match the filters; open it with them cleared
				return message.run === null ? step : step.run(go({ ...(search.tab === undefined ? {} : { tab: search.tab }), run: message.run }))
			}
			case "SucceededReconnect": return $.evolve({ notice: `Reconnected. Replay from the failed step to run it again.` })
			case "SucceededUpdateSettings":
				return $.evolve({ notice: message.settings.autoreplay ? "Autoreplay is on." : "Autoreplay is off. Failed runs wait for you to replay them." })
			case "SucceededDeleteRuns": return $.evolve({ notice: `Deleted ${plural(message.count, "run", "runs", localeOf($, undefined) ?? "en-US")}.` }).run(go(withSearch(search, "status", search.status)))
		}
	},
	view: (h, model) => {
		const { search, now } = h.props
		const history = h.queries.history
		const entries = AsyncResult.getOrElse(history, () => [] as ReadonlyArray<HistoryEntry>)
		const workflows = AsyncResult.getOrElse(h.queries.workflows, () => [])
		const settings = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value : undefined
		const shown = entries.filter(shownBy(search, now))
		const runs: ReadonlyArray<RunSummary> = shown.slice(0, model.limit).map((e) => e.run)
		const retry = HistoryPageMessage.ClickedRetry()
		const selected = h.queries.run
		const selectedId = AsyncResult.isSuccess(selected) && selected.value !== null ? selected.value.run.id : null
		const selectedWorkflow = AsyncResult.isSuccess(h.queries.workflow) ? h.queries.workflow.value : undefined
		const usageTab = search.tab === "usage"
		const chips = [
			search.status !== undefined && { key: "status", label: `Outcome: ${statusWords[search.status]}`, clear: HistoryPageMessage.PickedStatus({ status: "" }) },
			search.workflow !== undefined && { key: "workflow", label: `Workflow: ${workflows.find((w) => w.id === search.workflow)?.title ?? search.workflow}`, clear: HistoryPageMessage.PickedWorkflow({ workflow: "" }) },
			search.range !== undefined && { key: "range", label: rangeWords[search.range], clear: HistoryPageMessage.PickedRange({ range: "" }) },
			search.q !== undefined && { key: "q", label: `Has “${search.q}”`, clear: HistoryPageMessage.TypedSearch({ q: "" }) },
		].filter((c) => c !== false)
		const countText = `${plural(shown.length, "run", "runs", localeOf(h, undefined) ?? "en-US")}${chips.length > 0 ? ` of ${formatNumber(entries.length, localeOf(h, undefined) ?? "en-US")}` : ""}`
		const list = (status: "loading" | "ready") => RunHistory(h, { props: {
			label: status === "ready" ? countText : "Runs", agentId: "runs:all", runs, selected: selectedId, selectable: true, filters: false, status, timeZone, hideColumns: ["trigger"], hasMore: shown.length > model.limit,
		}, onEmit: only({
			RequestedOpen: ({ id }) => HistoryPageMessage.OpenedRun({ id }),
			RequestedReplay: ({ ids, from }) => HistoryPageMessage.RequestedReplay({ ids, from }),
			RequestedDelete: ({ ids }) => HistoryPageMessage.RequestedDeleteRuns({ ids }),
			RequestedMore: () => HistoryPageMessage.RequestedMoreRuns(),
		}) })
		const none = () => h.p.attrs(sx(styles.none)).children("Pick a run to see its steps.")
		const select = (label: string, value: string, options: ReadonlyArray<readonly [string, string]>, message: (value: string) => HistoryPageMessage) =>
			h.select.attrs({ "aria-label": label, ...sx(field.input, styles.select) }).value(value).on("change", ({ value: next }) => message(next))
				.children(options.map(([v, l]) => h.option.key(v).attrs({ value: v }).children(l)))

		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Run history" }],
				actions: [Button(h, { size: "sm" }).attrs({ "aria-label": "Notification settings" }).on("click", HistoryPageMessage.ClickedNotifications())
					.children(FrameIcon(h, "bell"), h.span.attrs(sx(styles.label)).children("Notifications"))],
			}),
			Tabs(h, {
				label: "Run history",
				variant: "underline",
				value: usageTab ? "usage" : "runs",
				items: [{ value: "runs", label: "Runs", count: entries.length }, { value: "usage", label: "Task usage" }],
				onChange: (tab) => HistoryPageMessage.PickedTab({ tab }),
				panelMode: "shared",
				style: styles.page,
				toolbarStyle: styles.tabs,
				panelStyle: styles.panel,
				beforePanels: h.div.key("notice").attrs({ ...sx(liveRegion.quiet), role: "status" }).children(model.notice !== null ? Callout(h, { tone: "neutral" }, model.notice) : null),
				panel: (tab) => tab === "usage"
				? UsageTab(h, h.queries.usage, now, retry, AsyncResult.isSuccess(history) ? usageDays(entries, now) : null)
				: [
					h.div.key("filters").attrs({ role: "group", "aria-label": "Filter runs", ...sx(styles.filters) }).children(
						Input(h, { style: styles.search }).attrs({ type: "search", "aria-label": "Search runs", placeholder: "Search runs and their data", autocomplete: "off", enterkeyhint: "search" })
							.value(search.q ?? "").on("input", ({ value }) => HistoryPageMessage.TypedSearch({ q: value })),
						select("Outcome", search.status ?? "", [["", "All outcomes"], ...HistoryStatus.literals.map((s) => [s, statusWords[s]] as const)], (status) => HistoryPageMessage.PickedStatus({ status })),
						select("Workflow", search.workflow ?? "", [["", "All workflows"], ...workflows.map((w) => [w.id, w.title] as const)], (workflow) => HistoryPageMessage.PickedWorkflow({ workflow })),
						select("Date", search.range ?? "", [["", "All time"], ...HistoryRange.literals.map((r) => [r, rangeWords[r]] as const)], (range) => HistoryPageMessage.PickedRange({ range })),
						h.span.attrs(sx(styles.spacer)),
						settings !== undefined && h.span.attrs({ title: "Replays a run once, 5 minutes later, when it failed for a reason that passes: a time-out or a rate limit.", ...sx(styles.autoreplay) }).children(
							Switch(h, { key: "autoreplay", checked: settings.autoreplay, size: "sm", label: "Autoreplay", onToggle: (on) => HistoryPageMessage.ToggledAutoreplay({ on }) }),
						),
					),
					chips.length > 0 && h.div.key("chips").attrs(sx(styles.chips)).children(
						chips.map((c) => h.span.key(c.key).attrs(sx(styles.chip)).children(
							h.span.attrs(sx(styles.chipText)).children(c.label),
							h.button.attrs({ type: "button", "aria-label": `Remove ${c.label}`, ...sx(styles.chipX) }).on("click", c.clear).children(h.span.attrs({ "aria-hidden": "true" }).children("×")),
						)),
						h.button.attrs({ type: "button", ...sx(styles.clear) }).on("click", HistoryPageMessage.ClickedClearFilters()).children("Clear all"),
					),
					h.div.key("split").attrs(sx(styles.split)).children(
						h.div.attrs(sx(styles.list, search.run !== undefined && styles.away)).children(
							// the count is the list's heading; this says it again when a filter changes it
							h.p.attrs({ role: "status", ...sx(visuallyHidden) }).children(AsyncResult.isSuccess(history) ? countText : null),
							QueryView(h, history, {
								label: "Loading runs",
								fill: true,
								loading: () => list("loading"),
								isEmpty: () => shown.length === 0,
								empty: () => EmptyState(h, { title: entries.length === 0 ? "No runs yet" : "No runs match", hint: entries.length === 0 ? "Runs show here once a published workflow starts." : search.q === undefined ? "Try another outcome, workflow or date." : "Try other words, or clear the filters.",
									actions: chips.length > 0 ? [Button(h, { size: "sm" }).on("click", HistoryPageMessage.ClickedClearFilters()).children("Clear filters")] : [] }),
								copy: { Unreachable: "Couldn’t load the run history." },
								retry,
								ready: () => list("ready"),
							}),
						),
						h.aside.attrs({ "aria-label": "Run detail", ...sx(styles.detail, search.run === undefined && styles.away) }).children(
							QueryView(h, selected, {
								label: "Loading run",
								fill: true,
								// nothing to open: the list says why
								loading: () => AsyncResult.isFailure(history) ? null : AsyncResult.isSuccess(history) && shown.length === 0 ? none() : SkeletonList(h, { label: "Loading run", shape: "text", count: 5 }),
								copy: { Unreachable: "Couldn’t load this run." },
								retry,
								ready: (record) => record === null ? none() : [
									selectedWorkflow !== undefined && h.div.key("head").attrs(sx(styles.detailHead)).children(
										h.a.attrs({ href: WorkflowRoute.print(WorkflowRoute.History({ search: withSearch(search, "status", search.status) })), ...sx(styles.link, styles.back) }).children("‹ All runs"),
										h.a.attrs({ href: workflowHref(selectedWorkflow.id), ...sx(styles.link) }).children(`Open ${selectedWorkflow.title}`),
									),
									RunFix(h, {
										run: record.run, fixes: AsyncResult.getOrElse(h.queries.assistant, () => null)?.fixes ?? [], steps: selectedWorkflow?.steps ?? [],
										watching: selectedWorkflow === undefined ? null : selectedWorkflow.policy.watch === true,
										onAnswer: (fix, answer) => HistoryPageMessage.AnsweredFix({ fix, run: record.run.id, answer }),
										onWatch: HistoryPageMessage.ClickedWatch(),
									}),
									RunDetail(h, { key: record.run.id, props: { run: record.run, steps: record.steps, timeZone }, onEmit: only({
										RequestedReplay: ({ ids, from }) => HistoryPageMessage.RequestedReplay({ ids, from }),
										RequestedReplayFromStep: ({ id, step }) => HistoryPageMessage.RequestedReplayFromStep({ run: id, step }),
										RequestedFix: ({ id, step }) => HistoryPageMessage.RequestedFix({ run: id, step }),
									}) }),
								],
							}),
						),
					),
				],
			}),
			Sheet(h, {
				key: "notifications", open: model.notifications, title: "Notifications", size: "sm",
				description: "Who hears about a failed run, and how.",
				onOpenChange: () => HistoryPageMessage.ClosedNotifications(),
				// a Sheet takes elements, so the four states sit in one
				children: [h.div.children(QueryView(h, h.queries.settings, {
					label: "Loading settings",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading settings", shape: "text", count: 3 }),
					copy: { Unreachable: "Couldn’t load notification settings." },
					retry,
					ready: (settings) => h.div.attrs(sx(styles.stack)).children(
					RadioGroup(h, {
						id: "notify", label: "Email the workflow’s owner", value: settings.notify,
						options: [
							{ value: "each", label: "For every failed run", description: "Within a minute, with the error and a link to replay." },
							{ value: "daily", label: "Once a day", description: "A summary at 09:00 of the day’s failed runs." },
							{ value: "off", label: "Never", description: "Failed runs still show in the history." },
						],
						onChange: (notify) => HistoryPageMessage.PickedNotify({ notify }),
					}),
					Switch(h, { key: "chat", checked: settings.chatAlerts, label: "Also post failed runs in #automation-alerts", onToggle: (on) => HistoryPageMessage.ToggledChatAlerts({ on }) }),
					Switch(h, { key: "autoreplay-sheet", checked: settings.autoreplay, label: "Autoreplay", onToggle: (on) => HistoryPageMessage.ToggledAutoreplay({ on }) }),
					h.p.attrs(sx(styles.settingNote)).children("Autoreplay runs a failed run once more, 5 minutes later, when it failed for a reason that passes, such as a time-out or a rate limit. A run that fails again waits for you."),
					),
				}))],
			}),
		)
	},
})

/** "Jan 1": the first day of the month after `now`, when the month's tasks reset. */
export const resetsAfter = (now: string, locale = "en-US") => {
	const at = new Date(now)
	return formatTime(new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1)), { locale }, { month: "short", day: "numeric", timeZone: "UTC" })
}

const UsageTab = (h: Html.H<HistoryPageMessage>, usage: AsyncResult.AsyncResult<TaskUsage, { readonly _tag: string }>, now: string, retry: HistoryPageMessage, days: ReadonlyArray<RunDay> | null) =>
	h.div.key("usage").attrs(sx(styles.usage)).children(QueryView(h, usage, {
		label: "Loading task usage",
		fill: true,
		loading: () => SkeletonList(h, { label: "Loading task usage", shape: "rows", count: 4 }),
		copy: { Unreachable: "Couldn’t load task usage." },
		retry,
		ready: (u) => UsageReport(h, u, now, days),
	}))

/** Runs, tasks and failures a day over the last 30 days, with the numbers as a CSV file. */
const RunsOverTime = (h: Html.H<HistoryPageMessage>, days: ReadonlyArray<RunDay>) => {
	const locale = localeOf(h, undefined) ?? "en-US"
	const totals = runTotals(days)
	return h.section.key("over-time").attrs({ "aria-labelledby": "usage-days", ...sx(styles.card) }).children(
		h.div.attrs(sx(styles.cardHead)).children(
			h.h2.attrs({ id: "usage-days", ...sx(styles.cardTitle) }).children(`Last ${USAGE_DAYS} days`),
			Button(h, { size: "sm" }).attrs({ "aria-label": "Download runs by day as CSV" }).on("click", HistoryPageMessage.ClickedDownload({ file: "days" })).children(FrameIcon(h, "download"), "CSV"),
		),
		h.div.attrs(sx(styles.stats)).children(
			Stat(h, { label: "Runs", value: totals.runs, trend: days.map((d) => d.runs), locale }),
			Stat(h, { label: "Tasks", value: totals.cost, trend: days.map((d) => d.cost), locale }),
			Stat(h, { label: "Failed runs", value: totals.failed, trend: days.map((d) => d.failed), good: "down", locale }),
			Stat(h, { label: "Succeeded", value: totals.successRate, format: { style: "percent" }, locale }),
		),
		Chart(h, { key: "runs-by-day", props: { type: "bar", label: "Succeeded and failed runs by day", series: runSeries(days), x: { kind: "time", unit: "day" }, stacked: "stacked", height: 220, locale,
			empty: `No runs in the last ${USAGE_DAYS} days.` } }),
		h.p.attrs(sx(styles.settingNote)).children("Tests aren’t counted."),
	)
}

const UsageReport = (h: Html.H<HistoryPageMessage>, u: TaskUsage, now: string, days: ReadonlyArray<RunDay> | null) => {
	return [
		h.section.key("month").attrs({ "aria-label": "This month", ...sx(styles.card) }).children(
			UsageMeter(h, { label: "Tasks", scope: u.plan, used: u.used, limit: u.limit, unit: "tasks", period: "this month", resets: `Resets ${resetsAfter(now, localeOf(h, undefined) ?? "en-US")}`,
				atLimit: "At the limit, workflows stop starting new runs until the month resets. Runs already going finish." }),
			h.p.attrs(sx(styles.settingNote)).children("A task is one action step that did its work. Triggers, filters, paths, tests and steps a replay reuses are free."),
		),
		days !== null && RunsOverTime(h, days),
		h.section.key("by-workflow").attrs({ "aria-labelledby": "usage-workflows", ...sx(styles.card) }).children(
			h.div.attrs(sx(styles.cardHead)).children(
				h.h2.attrs({ id: "usage-workflows", ...sx(styles.cardTitle) }).children("By workflow this month"),
				u.byWorkflow.length > 0 && Button(h, { size: "sm" }).attrs({ "aria-label": "Download tasks by workflow as CSV" }).on("click", HistoryPageMessage.ClickedDownload({ file: "workflows" })).children(FrameIcon(h, "download"), "CSV"),
			),
			u.byWorkflow.length === 0 ? EmptyState(h, { title: "No tasks yet this month" }) : BarList(h, {
				label: "Tasks by workflow",
				headings: ["Workflow", "Tasks", "Runs"],
				format: (n) => formatNumber(n, localeOf(h, undefined) ?? "en-US"),
				items: u.byWorkflow.map((w) => ({ id: w.id, label: w.title, value: w.tasks, href: workflowHref(w.id), columns: [formatNumber(w.runs, localeOf(h, undefined) ?? "en-US")] })),
			}),
		),
	]
}

export const HistoryPage = HistoryPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListHistory.layer, ListWorkflows.layer, GetSettings.layer, GetUsage.layer, GetRun.layer, GetWorkflow.layer, GetAssistant.layer, AnswerFix.layer, SetRunPolicy.layer,
		ReplayHistory.layer, ReplayHistoryFromStep.layer, ReconnectAccount.layer, UpdateSettings.layer, DeleteHistoryRuns.layer).pipe(Layer.provide(WorkflowsLive)),
))
