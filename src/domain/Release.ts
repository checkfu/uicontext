import { Schema } from "effect"
import type { Tone } from "../variants.ts"

// Releases: what ships together. A team keeps pipelines (web, mobile), each a row of stages a release
// moves through; a stage is planned, started, completed or canceled. A release names a version, sits in
// one stage, has a start and a target day, and gathers the issues that ship in it, with notes that are
// drafted, then published. A release in a completed or canceled stage is closed: it keeps the day it
// closed, and no longer moves or takes issues. The rules are here; an app keeps the releases and runs
// `changeReleases`, which answers the new state or a sentence saying why not.

export const ReleaseStageKind = /* @__PURE__ */ Schema.Literals(["planned", "started", "completed", "canceled"])
export type ReleaseStageKind = typeof ReleaseStageKind.Type

export const ReleaseStage = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, kind: ReleaseStageKind })
export type ReleaseStage = typeof ReleaseStage.Type

export const ReleasePipeline = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, stages: Schema.Array(ReleaseStage) })
export type ReleasePipeline = typeof ReleasePipeline.Type

export const ReleaseNotes = /* @__PURE__ */ Schema.Struct({
	state: Schema.Literals(["none", "draft", "published"]),
	body: Schema.String,
})
export type ReleaseNotes = typeof ReleaseNotes.Type

export const Release = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** "2.4.0"; may be empty */
	version: Schema.String,
	pipeline: Schema.String,
	stage: Schema.String,
	/** calendar days, `YYYY-MM-DD`, or "" for none */
	startDate: Schema.String,
	targetDate: Schema.String,
	/** the day it closed, "" while it's open */
	closedDay: Schema.String,
	/** the ids of the issues that ship in it */
	issues: Schema.Array(Schema.String),
	notes: ReleaseNotes,
})
export type Release = typeof Release.Type

export const Releases = /* @__PURE__ */ Schema.Struct({ pipelines: Schema.Array(ReleasePipeline), releases: Schema.Array(Release) })
export type Releases = typeof Releases.Type

export const ReleaseChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Create", { id: Schema.String, name: Schema.String, version: Schema.String, pipeline: Schema.String, startDate: Schema.String, targetDate: Schema.String }),
	Schema.TaggedStruct("Rename", { release: Schema.String, name: Schema.String, version: Schema.String }),
	/** to another stage of its pipeline; closing it keeps `today` as the day it closed */
	Schema.TaggedStruct("Move", { release: Schema.String, stage: Schema.String }),
	Schema.TaggedStruct("Schedule", { release: Schema.String, startDate: Schema.String, targetDate: Schema.String }),
	/** an issue ships in this release, and leaves any other open one */
	Schema.TaggedStruct("Attach", { release: Schema.String, issue: Schema.String }),
	Schema.TaggedStruct("Detach", { release: Schema.String, issue: Schema.String }),
	Schema.TaggedStruct("SaveNotes", { release: Schema.String, body: Schema.String }),
	/** publishes the notes (with `body` when they were being written), or takes them back to a draft */
	Schema.TaggedStruct("PublishNotes", { release: Schema.String, published: Schema.Boolean, body: Schema.NullOr(Schema.String) }),
])
export type ReleaseChange = typeof ReleaseChange.Type

/** The stages a new pipeline starts with. */
export const defaultReleaseStages: ReadonlyArray<ReleaseStage> = [
	{ id: "planned", name: "Planned", kind: "planned" },
	{ id: "in-progress", name: "In progress", kind: "started" },
	{ id: "released", name: "Released", kind: "completed" },
	{ id: "canceled", name: "Canceled", kind: "canceled" },
]

// ---- days ----------------------------------------------------------------------------------------

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/u
const DAY_MS = 86_400_000

/** "" (no day) or a real calendar day: 2026-02-30 isn't one. */
export const isDay = (value: string): boolean => {
	if (value === "") return true
	const m = DAY.exec(value)
	if (m === null) return false
	const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])]
	const d = new Date(Date.UTC(year, month - 1, day))
	return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
}

/** Why two days can't be a release's start and target, or null when they can. */
export const datesProblem = (startDate: string, targetDate: string): string | null =>
	!isDay(startDate) || !isDay(targetDate) ? "Use real days, as YYYY-MM-DD."
	: startDate !== "" && targetDate !== "" && startDate > targetDate ? "Start on or before the target day."
	: null

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS)

// ---- where a release stands ----------------------------------------------------------------------

export type ReleaseSchedule = "unscheduled" | "upcoming" | "in-window" | "due-soon" | "overdue" | "released-on-time" | "released-late" | "canceled"

/** A target this many days away or fewer is due soon. */
export const DUE_SOON_DAYS = 3

export const scheduleWords: Readonly<Record<ReleaseSchedule, string>> = {
	unscheduled: "No dates",
	upcoming: "Upcoming",
	"in-window": "On schedule",
	"due-soon": "Due soon",
	overdue: "Overdue",
	"released-on-time": "Released on time",
	"released-late": "Released late",
	canceled: "Canceled",
}

export const stageOf = (data: Releases, release: Release): ReleaseStage | undefined =>
	data.pipelines.find((p) => p.id === release.pipeline)?.stages.find((s) => s.id === release.stage)

/** open, or how it closed */
export const releaseStatus = (data: Releases, release: Release): "open" | "completed" | "canceled" => {
	const kind = stageOf(data, release)?.kind
	return kind === "completed" || kind === "canceled" ? kind : "open"
}

/** Where a release stands against its days on `today`; a closed one by the day it closed. */
export const scheduleOf = (data: Releases, release: Release, today: string): ReleaseSchedule => {
	const status = releaseStatus(data, release)
	const { startDate, targetDate } = release
	if (status === "canceled") return "canceled"
	if (status === "completed") return targetDate === "" || release.closedDay <= targetDate ? "released-on-time" : "released-late"
	if (targetDate !== "" && today > targetDate) return "overdue"
	if (targetDate !== "" && daysBetween(today, targetDate) <= DUE_SOON_DAYS) return "due-soon"
	if (startDate !== "" && today >= startDate) return "in-window"
	return startDate === "" && targetDate === "" ? "unscheduled" : "upcoming"
}

/** How a standing is tinted: late is a warning, shipped is a success. */
export const scheduleTone: Readonly<Record<ReleaseSchedule, Tone>> = {
	unscheduled: "neutral",
	upcoming: "neutral",
	"in-window": "accent",
	"due-soon": "warning",
	overdue: "danger",
	"released-on-time": "success",
	"released-late": "warning",
	canceled: "neutral",
}

/** A pipeline's releases: open ones by target day (none last), then closed ones, newest first. */
export const releasesIn = (data: Releases, pipeline: string): ReadonlyArray<Release> => {
	const all = data.releases.filter((r) => r.pipeline === pipeline)
	const open = all.filter((r) => releaseStatus(data, r) === "open").sort((a, b) => (a.targetDate || "9999").localeCompare(b.targetDate || "9999"))
	const closed = all.filter((r) => releaseStatus(data, r) !== "open").sort((a, b) => b.closedDay.localeCompare(a.closedDay))
	return [...open, ...closed]
}

/** How many of a pipeline's releases sit in each of its stages, in the pipeline's order. */
export const stageCounts = (data: Releases, pipeline: string): ReadonlyArray<{ readonly stage: ReleaseStage; readonly count: number }> =>
	(data.pipelines.find((p) => p.id === pipeline)?.stages ?? []).map((stage) => ({
		stage,
		count: data.releases.filter((r) => r.pipeline === pipeline && r.stage === stage.id).length,
	}))

/** "Web 2.4" or "Web 2.4 (2.4.0)" when the version says more than the name. */
export const releaseLabel = (release: Release) =>
	release.version === "" || release.name.includes(release.version) ? release.name : `${release.name} (${release.version})`

/** The open release an issue ships in, if any. */
export const releaseOfIssue = (data: Releases, issue: string): Release | undefined =>
	data.releases.find((r) => r.issues.includes(issue) && releaseStatus(data, r) === "open") ?? data.releases.find((r) => r.issues.includes(issue))

// ---- changes -------------------------------------------------------------------------------------

const NAME_MAX = 80

/** The releases after a change on `today`, or why it can't happen. */
export const changeReleases = (data: Releases, change: ReleaseChange, today: string): Releases | string => {
	if (change._tag === "Create") {
		const name = change.name.trim()
		if (name === "") return "Name the release."
		if (name.length > NAME_MAX) return `Keep the name under ${NAME_MAX} characters.`
		const pipeline = data.pipelines.find((p) => p.id === change.pipeline)
		if (pipeline === undefined) return "That pipeline is gone."
		const first = pipeline.stages.find((s) => s.kind === "planned") ?? pipeline.stages.find((s) => s.kind === "started")
		if (first === undefined) return "That pipeline has no planned or started stage to start in."
		const problem = datesProblem(change.startDate, change.targetDate)
		if (problem !== null) return problem
		const release: Release = {
			id: change.id, name, version: change.version.trim(), pipeline: pipeline.id, stage: first.id,
			startDate: change.startDate, targetDate: change.targetDate, closedDay: "", issues: [], notes: { state: "none", body: "" },
		}
		return { ...data, releases: [...data.releases, release] }
	}
	const release = data.releases.find((r) => r.id === change.release)
	if (release === undefined) return "That release is gone."
	const open = releaseStatus(data, release) === "open"
	const put = (next: Release): Releases => ({ ...data, releases: data.releases.map((r) => (r.id === next.id ? next : r)) })
	switch (change._tag) {
		case "Rename": {
			const name = change.name.trim()
			if (name === "") return "Name the release."
			if (name.length > NAME_MAX) return `Keep the name under ${NAME_MAX} characters.`
			return put({ ...release, name, version: change.version.trim() })
		}
		case "Move": {
			const stage = data.pipelines.find((p) => p.id === release.pipeline)?.stages.find((s) => s.id === change.stage)
			if (stage === undefined) return "That stage isn't in the release's pipeline."
			if (stage.id === release.stage) return data
			const closing = stage.kind === "completed" || stage.kind === "canceled"
			return put({ ...release, stage: stage.id, closedDay: closing ? (open ? today : release.closedDay) : "" })
		}
		case "Schedule": {
			const problem = datesProblem(change.startDate, change.targetDate)
			return problem ?? put({ ...release, startDate: change.startDate, targetDate: change.targetDate })
		}
		case "Attach": {
			if (!open) return "That release is closed: it no longer takes issues."
			if (release.issues.includes(change.issue)) return data
			// an issue ships once: it leaves any other open release
			const moved = data.releases.map((r) => (r.id !== release.id && releaseStatus(data, r) === "open" ? { ...r, issues: r.issues.filter((i) => i !== change.issue) } : r))
			return { ...data, releases: moved.map((r) => (r.id === release.id ? { ...r, issues: [...r.issues, change.issue] } : r)) }
		}
		case "Detach":
			if (!open) return "That release is closed: its issues stay."
			return put({ ...release, issues: release.issues.filter((i) => i !== change.issue) })
		case "SaveNotes":
			if (release.notes.state === "published") return "These notes are published. Unpublish them to change them."
			return put({ ...release, notes: { state: change.body.trim() === "" ? "none" : "draft", body: change.body } })
		case "PublishNotes": {
			const body = change.published ? (change.body ?? release.notes.body) : release.notes.body
			if (change.published && body.trim() === "") return "Write the notes before publishing them."
			return put({ ...release, notes: { state: change.published ? "published" : "draft", body } })
		}
	}
}
