import { Schema } from "effect"
import { Query } from "effect/ui"
import type { Item } from "../../../domain/Record.ts"
import { categoryOf, type WorkflowState } from "../../../domain/Workflow.ts"
import { dateTimeFormat, formatCount } from "../../../domain/Format.ts"
import { healthLabel, type Project } from "./Workspace.ts"

// The weekly digest: one team's week, Monday to Sunday (UTC), written up from what it completed,
// started, filed and left open, with its projects' updates. A digest is kept by team and week, so
// opening the week again shows the one already written; Write again asks for a new one.

const DAY = 86_400_000
const WEEK = 7 * DAY

export const Digest = /* @__PURE__ */ Schema.Struct({
	team: Schema.String,
	/** the week's Monday, YYYY-MM-DD */
	week: Schema.String,
	/** Markdown: a headline, then what shipped, what's in flight and what needs attention */
	text: Schema.String,
	/** when it was written, ISO */
	at: Schema.String,
})
export type Digest = typeof Digest.Type

export const DigestTag = Query.Tag("issue-tracker/digest")

const pad = (n: number) => String(n).padStart(2, "0")
/** YYYY-MM-DD of a moment, in UTC. */
export const dayName = (ms: number) => {
	const d = new Date(ms)
	return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** The Monday (UTC) of the week that holds `iso`, as YYYY-MM-DD. */
export const weekOf = (iso: string): string => {
	const day = Math.floor(Date.parse(iso) / DAY)
	// 1970-01-01 was a Thursday: day 0 is 3 days after a Monday
	return dayName((day - ((((day + 3) % 7) + 7) % 7)) * DAY)
}

/** The week `weeks` after the one starting `week`. */
export const shiftWeek = (week: string, weeks: number) => dayName(Date.parse(`${week}T00:00:00.000Z`) + weeks * WEEK)

/** "Dec 1 – Dec 7", in the reader's language. */
export const weekLabel = (week: string, locale?: string) => {
	const start = Date.parse(`${week}T00:00:00.000Z`)
	const f = dateTimeFormat(locale ?? "en-US", { month: "short", day: "numeric", timeZone: "UTC" })
	return `${f.format(start)} – ${f.format(start + 6 * DAY)}`
}

const inWeek = (value: unknown, start: number) => {
	if (typeof value !== "string" || value === "") return false
	const at = Date.parse(value.length === 10 ? `${value}T12:00:00.000Z` : value)
	return at >= start && at < start + WEEK
}

/**
 * The sample's digest of a team's week, as Markdown: a headline, then what shipped, what's in flight,
 * what needs attention and what was filed, naming issues by key. An empty section says so. A backend
 * gives the same material to its model.
 */
export const writeDigest = (
	team: string,
	week: string,
	now: string,
	issues: ReadonlyArray<Item>,
	states: ReadonlyArray<WorkflowState>,
	projects: ReadonlyArray<Pick<Project, "name" | "teams" | "updates">>,
): string => {
	const start = Date.parse(`${week}T00:00:00.000Z`)
	const mine = issues.filter((i) => i.values["team"] === team)
	const category = (i: Item) => categoryOf(states, i.values["status"]) ?? ""
	const open = (i: Item) => !["completed", "canceled"].includes(category(i))
	const completed = mine.filter((i) => category(i) === "completed" && inWeek(i.values["completedAt"], start))
	const started = mine.filter((i) => category(i) === "started" && inWeek(i.values["startedAt"], start))
	const filed = mine.filter((i) => inWeek(i.values["created"], start))
	const urgent = mine.filter((i) => open(i) && (i.values["priority"] === "urgent" || i.values["priority"] === "high"))
	// started over a week before the week ended, and still not done
	const stale = mine.filter((i) => category(i) === "started" && typeof i.values["startedAt"] === "string" && Date.parse(i.values["startedAt"]) < Math.min(start + WEEK, Date.parse(now)) - WEEK)
	const updates = projects.filter((p) => p.teams.includes(team)).flatMap((p) => p.updates.filter((u) => inWeek(u.at, start)).map((u) => ({ project: p.name, ...u })))
	const line = (i: Item) => `- ${i.id} ${i.title}`
	const list = (items: ReadonlyArray<Item>, max: number) => [...items.slice(0, max).map(line), ...(items.length > max ? [`- and ${formatCount(items.length - max, "more")}`] : [])]
	const going = Date.parse(now) < start + WEEK
	const headline = completed.length === 0
		? `Nothing shipped${going ? " yet" : ""} this week; ${formatCount(mine.filter(open).length, "issue")} open, ${urgent.length} urgent or high.`
		: `Shipped ${formatCount(completed.length, "issue")}${started.length === 0 ? "" : ` and started ${started.length}`}; ${urgent.length === 0 ? "nothing urgent is open" : `${urgent.length} urgent or high still open`}.`
	return [
		`**${headline}**`,
		"",
		"### Shipped",
		...(completed.length === 0 ? ["Nothing was completed."] : list(completed, 12)),
		"",
		"### In flight",
		...(started.length === 0 ? ["Nothing new started."] : list(started, 10)),
		"",
		"### Needs attention",
		...(urgent.length === 0 && stale.length === 0 ? ["Nothing urgent, and nothing stuck."] : [
			...list(urgent, 8),
			...(stale.length === 0 ? [] : ["", `Started over a week ago and still open: ${stale.slice(0, 6).map((i) => i.id).join(", ")}${stale.length > 6 ? "…" : ""}.`]),
		]),
		"",
		"### Filed",
		...(filed.length === 0 ? ["No new issues."] : list(filed, 8)),
		...(updates.length === 0 ? [] : ["", "### Project updates", ...updates.map((u) => `- ${u.project} (${healthLabel[u.health]}): ${u.body.split("\n")[0]!.slice(0, 200)}`)]),
	].join("\n")
}
