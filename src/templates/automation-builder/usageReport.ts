import { toCsv } from "../../domain/Csv.ts"
import { type RunDay, runsByDay } from "../../domain/Run.ts"
import type { ChartSeries } from "../../charts/Data.ts"
import type { HistoryEntry, TaskUsage } from "./domain/Workflow.ts"

// What the workspace's runs did over the last 30 days, for the browser's Task usage tab and the
// phone's usage screen alike: the days, the chart's series, and the same numbers as CSV files.

export const USAGE_DAYS = 30

/** The last 30 days of runs, every workflow's, oldest first. */
export const usageDays = (entries: ReadonlyArray<HistoryEntry>, now: string): ReadonlyArray<RunDay> => runsByDay(entries.map((e) => e.run), now, USAGE_DAYS)

/** Succeeded and failed runs a day, stacked, the failures in red over the rest. */
export const runSeries = (days: ReadonlyArray<RunDay>): ReadonlyArray<ChartSeries> => [
	{ id: "succeeded", label: "Succeeded", color: "quiet", points: days.map((d) => ({ x: d.day, y: d.succeeded })) },
	{ id: "failed", label: "Failed", color: 8, points: days.map((d) => ({ x: d.day, y: d.failed })) },
]

export const daysCsv = (days: ReadonlyArray<RunDay>) =>
	toCsv(["Day", "Runs", "Succeeded", "Failed", "Tasks"], days.map((d) => [d.day, d.runs, d.succeeded, d.failed, d.cost]))

export const workflowsCsv = (usage: TaskUsage) =>
	toCsv(["Workflow", "Id", "Runs this month", "Tasks this month"], usage.byWorkflow.map((w) => [w.title, w.id, w.runs, w.tasks]))

/** The files the usage offers, by name. */
export const usageFiles = { days: "runs-by-day.csv", workflows: "tasks-by-workflow.csv" } as const
export type UsageFile = keyof typeof usageFiles
