import { Link } from "@effect/ui-native/kit/Link"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import type { RunSummary } from "../domain/Run.ts"
import { formatAmount } from "../domain/Format.ts"
import { refusalOf } from "../domain/Outcome.ts"
import { formatDateTime, formatDuration } from "../domain/Time.ts"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { runsLabels } from "../locale/en/runs.ts"
import {
	canDelete,
	canReplay,
	canStop,
	filterIn,
	filterOf,
	filterWords,
	RUN_PAGE,
	RunHistoryLogic,
	RunHistoryMessage,
	shownOf,
	statusTone,
	statusWords,
} from "../Runs.core.ts"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { Checkbox } from "./Checkbox.ts"
import { Chip } from "./Chip.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { EmptyState } from "./EmptyState.ts"
import { Menu } from "./Menu.ts"
import { LoadMore } from "./QueryView.ts"
import { RowSeparator } from "./Separator.ts"
import { SkeletonList } from "./Skeleton.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

const { t } = labels(runsLabels)

// Run History on a phone: the same runs as the browser's table (../Runs.ts), as a list on a card.
// Each run is a row: its status, what ran and why it failed, then when it started, what started it,
// how long it took and what it cost. A row opens its run; Stop and Replay sit under it, and Delete
// waits in its ⋯ menu. Chips filter by outcome; with `selectable`, boxes tick runs for a bulk replay
// or delete. A replay with side effects and every delete ask first.
//
//   RunHistory(h, { props: { label: "Runs", runs, status: "ready", timeZone },
//     onEmit: { RequestedOpen: ({ id }) => Msg.Opened({ id }), RequestedStop: ({ id }) => Msg.Stopped({ id }) } })

const styles = themed((t) => ({
	wrap: { gap: t.space.md },
	label: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted, textTransform: "uppercase", paddingHorizontal: t.space.lg },
	bulk: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.space.sm, paddingHorizontal: t.space.lg },
	bulkText: { ...t.type.meta, color: t.color.fg, flexGrow: 1 },
	card: { borderRadius: t.corner.card, backgroundColor: t.color.panel, overflow: "hidden" },
	group: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted, paddingHorizontal: t.space.lg, paddingTop: t.space.md, paddingBottom: t.space.xs },
	row: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md, paddingStart: t.space.lg },
	rowSelected: { backgroundColor: t.color.selected },
	check: { paddingTop: t.space.md },
	main: { flex: 1, minWidth: 0, paddingVertical: t.space.md, paddingEnd: t.space.lg, gap: t.space.xs },
	pressed: { backgroundColor: t.color.hover },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	title: { ...t.type.body, flexShrink: 1, fontWeight: t.weight.medium, color: t.color.fg },
	tag: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xs, borderRadius: t.corner.pill, backgroundColor: t.color.selected, overflow: "hidden" },
	reason: { ...t.type.meta, color: t.color.danger },
	sub: { ...t.type.meta, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	actions: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingEnd: t.space.lg, paddingBottom: t.space.md, marginTop: -t.space.xs },
	grow: { flex: 1 },
	filters: { flexDirection: "row", gap: t.space.sm, paddingHorizontal: t.space.lg },
} as const))

export const RunHistory = Native.component(RunHistoryLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const where = { timeZone: props.timeZone, locale: props.locale }
		if (props.status === "loading") return SkeletonList(h, { label: t(h, "runs.loadingLabel", { label: props.label.toLowerCase() }), shape: "rows", count: 5 })
		if (props.runs.length === 0) {
			const hint = props.empty === undefined ? t(h, "runs.runsShowHereOnce") : props.empty.hint
			return EmptyState(h, { title: props.empty?.title ?? t(h, "runs.noRunsYet"), ...(hint === undefined ? {} : { hint }) })
		}
		const selectable = props.selectable === true
		const hidden = props.hideColumns ?? []
		const counts = { all: props.runs.length, failed: 0, succeeded: 0, active: 0, other: 0 }
		for (const run of props.runs) counts[filterOf(run)]++
		const kinds = (["failed", "succeeded", "active", "other"] as const).filter((f) => counts[f] > 0)
		const filter = filterIn(props, model)
		const shown = shownOf(props, model)
		const drawn = shown.slice(0, ((model.pages ?? 0) + 1) * RUN_PAGE)
		const groups: Array<{ readonly name: string | undefined; readonly runs: Array<RunSummary> }> = []
		for (const run of drawn) {
			const existing = groups.find((g) => g.name === run.group)
			if (existing !== undefined) existing.runs.push(run)
			else groups.push({ name: run.group, runs: [run] })
		}
		const count = (n: number) => new Intl.NumberFormat(props.locale).format(n)
		const confirming = model.confirming
		const confirmRuns = confirming === null ? [] : props.runs.filter((r) => confirming.ids.includes(r.id))

		const row = (run: RunSummary, last: boolean) => {
			const when = formatDateTime(run.startedAt, where)
			const name = `${run.title}, ${when}`
			const status = run.statusLabel ?? statusWords[run.status]
			const refusal = refusalOf(run.outcome)
			const tags = [run.test === true ? t(h, "runs.test") : undefined, run.version, (run.replayCount ?? 0) > 0 ? t(h, "runs.replayedReplaycount", { replayCount: run.replayCount }) : undefined]
				.filter((x) => x !== undefined)
			const meta = [
				when,
				hidden.includes("trigger") ? undefined : run.trigger,
				hidden.includes("duration") || run.durationMs === undefined ? undefined : formatDuration(run.durationMs, props.locale),
				hidden.includes("cost") || run.cost === undefined ? undefined : formatAmount(run.cost, props.locale),
			].filter((x) => x !== undefined && x !== "").join(" · ")
			const selected = props.selected === run.id
			const body = [
				h.view.key("head").style(s.head).children(
					StatusBadge(h, { tone: run.statusTone ?? statusTone[run.status], label: status }),
					h.text.style(s.title).prop("numberOfLines", 2).children(run.title),
					...tags.map((tag) => h.text.key(tag).style(s.tag).children(tag)),
				),
				run.reason !== undefined && h.text.key("reason").style(run.status === "failed" ? s.reason : s.sub).children(run.reason),
				refusal !== null && h.text.key("refusal").style(s.reason).prop("role", "alert").children(refusal),
				run.onBehalfOf !== undefined && h.text.key("for").style(s.sub).children(t(h, "runs.forName", { name: run.onBehalfOf.name })),
				h.text.key("meta").style(s.meta).children(meta),
			] as const
			// the words in the order they show, so the name holds what a reader sees
			const label = [status, run.title, ...tags, run.reason, run.onBehalfOf === undefined ? undefined : t(h, "runs.forName", { name: run.onBehalfOf.name }), meta].filter((x) => x !== undefined && x !== "").join(", ")
			const feedback = pressFeedback(s.pressed)
			const main = run.href !== undefined
				? Link(h, { href: run.href, props: feedback }).style(s.main).prop("role", "link")
				: Pressable(h, { onPress: RunHistoryMessage.ClickedRun({ id: run.id }), props: feedback }).style(s.main).prop("role", "button")
			const stop = canStop(run)
			const again = canReplay(run, "failed")
			const remove = canDelete(run)
			return h.view.key(run.id).children(
				h.view.style({ ...s.row, ...(selected ? s.rowSelected : {}) }).children(
					selectable && h.view.key("check").style(s.check).children(Checkbox(h, {
						checked: model.checked.includes(run.id),
						ariaLabel: t(h, "runs.selectName", { name }),
						onToggle: (checked) => RunHistoryMessage.ToggledRun({ id: run.id, checked }),
					})),
					main.key("main")
						.prop("accessibilityLabel", label)
						.prop("accessibilityState", selected ? { selected: true } : undefined)
						.prop("testID", `run-${run.id}`)
						.children(...body),
				),
				(stop || again || remove) && h.view.key("actions").style({ ...s.actions, paddingLeft: theme.space.lg + (selectable ? 20 + theme.space.md : 0) }).children(
					stop && Button(h, { label: t(h, "runs.stop"), size: "sm", onPress: RunHistoryMessage.ClickedStop({ id: run.id }), testID: `run-stop-${run.id}` }).prop("accessibilityLabel", t(h, "runs.stopName", { name })),
					again && Button(h, { label: t(h, "runs.replay"), size: "sm", onPress: RunHistoryMessage.ClickedReplay({ id: run.id, from: "failed" }), testID: `run-replay-${run.id}` }).prop("accessibilityLabel", t(h, "runs.replayName", { name })),
					h.view.style(s.grow),
					// delete waits behind the ⋯: a red word on every row shouts
					remove && Menu(h, {
						key: `more-${run.id}`,
						props: { label: t(h, "runs.moreForName", { name }), iconOnly: true, size: "sm", emphasis: "ghost", align: "end", entries: [{ _tag: "Item", value: "delete", label: t(h, "runs.delete"), tone: "danger" }] },
						onEmit: only({ RequestedPick: () => RunHistoryMessage.ClickedDelete({ id: run.id }) }),
					}),
				),
				!last && h.view.key("line").children(RowSeparator(h, { inset: theme.space.lg })),
			)
		}

		return h.view.style(s.wrap).prop("accessibilityLabel", props.label).children(
			props.notice !== undefined && props.notice !== null && h.view.key("notice").children(Callout(h, { tone: props.notice.tone, ...(props.notice.href === undefined ? {} : { href: props.notice.href }) }, props.notice.text)),
			h.text.key("label").style(s.label).prop("role", "heading").children(props.label),
			selectable && model.checked.length > 0 && h.view.key("bulk").style(s.bulk).prop("accessibilityLabel", t(h, "runs.selectedRuns")).children(
				h.text.style(s.bulkText).children(t(h, "runs.formatSelected", { format: count(model.checked.length) })),
				Button(h, { label: t(h, "runs.replay"), size: "sm", onPress: RunHistoryMessage.ClickedReplayChecked() }),
				Button(h, { label: t(h, "runs.delete"), size: "sm", tone: "danger", onPress: RunHistoryMessage.ClickedDeleteChecked() }),
				Button(h, { label: t(h, "runs.clear"), size: "sm", emphasis: "ghost", onPress: RunHistoryMessage.ToggledAll({ checked: false }) }),
			),
			// one row that scrolls sideways, so the runs start at the same height whatever the outcomes
			kinds.length > 1 && props.filters !== false && h.scroll.key("filters").horizontal(true).prop("showsHorizontalScrollIndicator", false).contentContainerStyle(s.filters)
				.prop("role", "list").prop("accessibilityLabel", t(h, "runs.showRuns")).children(
					...(["all", ...kinds] as const).map((f) =>
						h.view.key(f).children(Chip(h, { label: `${t(h, filterWords[f])} ${count(counts[f])}`, selected: filter === f, onPress: RunHistoryMessage.ClickedFilter({ filter: f }) }))),
				),
			h.view.key("card").style(s.card).children(
				...groups.flatMap((g, gi) => [
					g.name !== undefined && h.text.key(`group:${g.name}`).style(s.group).prop("role", "heading").children(g.name),
					...g.runs.map((run, i) => row(run, gi === groups.length - 1 && i === g.runs.length - 1)),
				]),
			),
			LoadMore(h, { hasMore: drawn.length < shown.length || (props.hasMore ?? props.more), loadingMore: props.loadingMore, onMore: RunHistoryMessage.ClickedMore(), label: t(h, "runs.loadOlderRuns") }),
			ConfirmDialog(h, {
				open: confirming !== null,
				title: confirming?.action === "delete"
					? t(h, "runs.deleteValue", { value: confirming.ids.length === 1 ? t(h, "runs.thisRun") : t(h, "runs.lengthRuns", { length: confirming.ids.length }) })
					: t(h, "runs.replayValue", { value: confirming !== null && confirming.ids.length > 1 ? t(h, "runs.lengthRuns", { length: confirming.ids.length }) : t(h, "runs.thisRun") }),
				description: confirming?.action === "delete"
					? `${confirmRuns.map((r) => r.title).join(", ")}. Their history and data are removed and can't be restored.`
					: `${confirmRuns.map((r) => r.title).join(", ")}. Replaying repeats what ${confirming !== null && confirming.ids.length > 1 ? "they" : "it"} did, including messages sent and records written.`,
				confirmLabel: confirming?.action === "delete" ? t(h, "runs.delete") : t(h, "runs.replay"),
				onCancel: RunHistoryMessage.ClickedCancelConfirm(),
				onConfirm: RunHistoryMessage.ConfirmedAction(),
			}),
		)
	},
})
