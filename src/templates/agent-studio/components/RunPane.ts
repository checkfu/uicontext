import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "../../../Button.ts"
import { Terminal } from "../../../Shell.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import type { TerminalEntry } from "../../../domain/Terminal.ts"
import { color, corner, font, space, stroke } from "../../../tokens.stylex.ts"
import { actionToRun, liveRun, type RepoAction, type Run, RUN_TABS, runEntry, servedUrl, stageWords } from "../domain/Run.ts"
import { PillSelect } from "./Pickers.ts"

// The Terminal pane: what the agent ran, and four tabs a person runs the repository's actions in. Pick
// a tab and an action and press Run; the tab shows what the command prints as it arrives, with Stop
// while it goes. A tab's dot says how its last run stands.

const styles = stylex.create({
	pane: { display: "flex", flexDirection: "column", gap: space.md, minHeight: 0 },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	tabs: { display: "flex", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	tab: { display: "inline-flex", alignItems: "center", gap: space.xs, fontVariantNumeric: "tabular-nums" },
	dot: { inlineSize: 8, blockSize: 8, borderRadius: corner.pill, backgroundColor: color.faint, flexShrink: 0 },
	dotRunning: { backgroundColor: color.info },
	dotOk: { backgroundColor: color.success },
	dotBad: { backgroundColor: color.danger },
	divider: { inlineSize: stroke.hairline, alignSelf: "stretch", backgroundColor: color.line, marginInline: space.xs },
	spacer: { flexGrow: 1 },
	stage: { margin: 0, fontSize: font.xs, color: color.muted },
	stageBad: { color: color.danger },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
})

const dotOf = (r: Run | undefined) =>
	r === undefined ? undefined : liveRun(r) ? styles.dotRunning : r.stage === "succeeded" ? styles.dotOk : r.stage === "failed" ? styles.dotBad : undefined

export const RunPane = <M>(h: Html.H<M>, o: {
	readonly agent: ReadonlyArray<TerminalEntry>
	readonly agentBusy: boolean
	readonly actions: ReadonlyArray<RepoAction>
	readonly fallback: string | undefined
	readonly runs: ReadonlyArray<Run>
	/** 0 is the agent's terminal; 1 to 4 the person's tabs */
	readonly tab: number
	readonly picked: string | null
	readonly busy: boolean
	readonly canRun: boolean
	readonly error: string | null
	readonly onTab: (tab: number) => M
	readonly onAction: (name: string) => M
	readonly onRun: (tab: number, action: string) => M
	readonly onStop: (tab: number) => M
	/** opens the browser pane on what a server serves */
	readonly onPreview?: M
}) => {
	const run = o.runs.find((r) => r.tab === o.tab)
	const action = actionToRun(o.actions, o.fallback, o.picked)
	const live = liveRun(run)
	const tabButton = (tab: number, label: string, r: Run | undefined) => h.li.key(String(tab)).children(
		h.button.attrs({
			type: "button", "aria-pressed": tab === o.tab ? "true" : "false",
			"aria-label": tab === 0 ? "Agent's commands" : `Terminal ${tab}${r === undefined ? "" : `, ${r.action}: ${stageWords(r)}`}`,
			...sx(...buttonStyle({ size: "sm", emphasis: tab === o.tab ? "soft" : "ghost" }), styles.tab),
		}).on("click", o.onTab(tab)).children(tab !== 0 && h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, dotOf(r)) }), label),
	)
	return h.div.attrs(sx(styles.pane)).children(
		h.div.attrs({ role: "toolbar", "aria-label": "Terminals", ...sx(styles.bar) }).children(
			h.ul.attrs({ "aria-label": "Terminal tabs", ...sx(styles.tabs) }).children(
				tabButton(0, "Agent", undefined),
				...(o.actions.length === 0 ? [] : RUN_TABS.map((tab) => tabButton(tab, String(tab), o.runs.find((r) => r.tab === tab)))),
			),
			o.tab !== 0 && o.canRun && action !== undefined && [
				h.span.key("divider").attrs({ "aria-hidden": "true", ...sx(styles.divider) }),
				PillSelect(h, {
					// while a tab runs, it names what it runs
					label: "Action", value: live && run !== undefined ? run.action : action.name, mono: true, disabled: live,
					options: o.actions.map((a) => ({ value: a.name, label: a.port === undefined ? a.name : `${a.name} (port ${a.port})` })),
					picked: o.onAction,
				}),
				live
					? h.button.key("stop").attrs({ type: "button", "aria-disabled": o.busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "outline", tone: "danger" })) })
						.on("click", o.onStop(o.tab)).children("Stop")
					: h.button.key("run").attrs({ type: "button", "aria-disabled": o.busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
						.on("click", o.onRun(o.tab, action.name)).children("Run"),
			],
			h.span.key("spacer").attrs(sx(styles.spacer)),
			o.tab !== 0 && o.onPreview !== undefined && servedUrl(run) !== null && h.button.key("preview")
				.attrs({ type: "button", title: `Open ${servedUrl(run)} in the browser pane`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
				.on("click", o.onPreview).children("Open preview"),
			h.p.key("stage").attrs({ role: "status", ...sx(liveRegion.quiet, styles.stage, run?.stage === "failed" && styles.stageBad) }).children(o.tab !== 0 && run !== undefined ? `${run.action}: ${stageWords(run)}` : null),
		),
		o.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(o.error),
		o.tab === 0
			? Terminal(h, { label: "Agent's commands", entries: o.agent, streaming: o.agentBusy, empty: { title: "Nothing has run yet", hint: "Commands the agent runs show here with their output." } })
			: Terminal(h, {
				label: `Terminal ${o.tab}`, entries: run === undefined ? [] : [runEntry(run)], streaming: live,
				empty: o.canRun
					? { title: `Terminal ${o.tab} is free`, hint: action === undefined ? "This repository has no actions yet." : `Press Run to start ${action.name}.` }
					: { title: `Terminal ${o.tab} is free`, hint: "Only people who can change this workspace run actions." },
			}),
	)
}
