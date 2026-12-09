import { Schema } from "effect"
import type { TerminalEntry } from "../../../domain/Terminal.ts"

// A repository's actions (named commands: dev, test, lint) and the four terminal tabs they run in.
// A person picks a tab and an action and presses Run; the tab shows what the command prints as it
// arrives, with Stop while it goes. A dev server keeps running, on its port, until it's stopped.

export const RUN_TABS = [1, 2, 3, 4] as const

export const RepoAction = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	command: Schema.String,
	/** the port a server it starts listens on */
	port: Schema.optional(Schema.Number),
})
export type RepoAction = typeof RepoAction.Type

export const RunStage = /* @__PURE__ */ Schema.Literals(["running", "succeeded", "failed", "stopped"])
export type RunStage = typeof RunStage.Type

/** The latest run in one terminal tab: what ran, how it stands and what it printed. */
export const Run = /* @__PURE__ */ Schema.Struct({
	tab: Schema.Number,
	action: Schema.String,
	command: Schema.String,
	stage: RunStage,
	output: Schema.Array(Schema.Struct({ text: Schema.String, error: Schema.optional(Schema.Boolean) })),
	exitCode: Schema.optional(Schema.Number),
	/** a server it started, once it listens */
	port: Schema.optional(Schema.Number),
})
export type Run = typeof Run.Type

export const liveRun = (r: Run | undefined): boolean => r?.stage === "running"

/** "Serving on port 5173", "Running", "Finished", "Failed with exit code 1", "Stopped" */
export const stageWords = (r: Run): string =>
	r.stage === "running" ? (r.port !== undefined ? `Serving on port ${r.port}` : "Running")
		: r.stage === "succeeded" ? "Finished"
		: r.stage === "failed" ? `Failed with exit code ${r.exitCode ?? 1}`
		: "Stopped"

/** The action Run runs: the one picked, else the repository's default, else the first. */
export const actionToRun = (actions: ReadonlyArray<RepoAction>, fallback: string | undefined, picked: string | null): RepoAction | undefined =>
	actions.find((a) => a.name === picked) ?? actions.find((a) => a.name === fallback) ?? actions[0]

/** The tab's run as the terminal draws it. */
export const runEntry = (r: Run): TerminalEntry => ({
	id: `run-${r.tab}`, command: r.command, output: r.output,
	...(r.stage === "running" ? { exitCode: null } : { exitCode: r.exitCode ?? (r.stage === "succeeded" ? 0 : 130) }),
})

/** The tab Run should use when none is picked: the first free one, else the first. */
export const freeTab = (runs: ReadonlyArray<Run>): number => RUN_TABS.find((t) => !liveRun(runs.find((r) => r.tab === t))) ?? RUN_TABS[0]
