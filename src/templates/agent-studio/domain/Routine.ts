import { Schema } from "effect"
import { cronProblem, cronWords, nextCron } from "../../../domain/Cron.ts"
import { Effort } from "./Workspace.ts"

// Routines: a prompt an agent runs on a schedule, or when something happens on the code host, in a
// workspace of its own, as the person who made it. Each time it comes up is a run: started (a new
// workspace, or the routine's last one when it reuses it and that one is idle), skipped while the
// last run still works, or refused when the repository, the budget or the owner's access says no.
// A refusal is recorded, never retried; three in a row turn the routine off. Only its owner changes
// or runs it; its owner or an admin turns it off or deletes it.

/** Refusals in a row before a routine turns itself off. */
export const MAX_REFUSALS = 3
export const MAX_NAME = 80
export const MAX_PROMPT = 8_000
/** Runs a routine's history keeps. */
export const MAX_RUNS = 50

/** What on the code host starts a routine. */
export const HostEvent = /* @__PURE__ */ Schema.Literals(["pull_request_opened", "ci_failed", "issue_labelled"])
export type HostEvent = typeof HostEvent.Type

export const RoutineTrigger = /* @__PURE__ */ Schema.Union([
	/** five cron fields, in UTC */
	Schema.TaggedStruct("Schedule", { cron: Schema.String }),
	/** `label` narrows "issue_labelled" to one label; "" for any */
	Schema.TaggedStruct("Event", { on: HostEvent, label: Schema.String }),
])
export type RoutineTrigger = typeof RoutineTrigger.Type

/** Why a routine is off. */
export const OffReason = /* @__PURE__ */ Schema.Literals(["owner", "admin", "owner_lost_access", "too_many_refusals"])
export type OffReason = typeof OffReason.Type

export const RunCause = /* @__PURE__ */ Schema.Literals(["schedule", "event", "manual"])
export type RunCause = typeof RunCause.Type

export const RoutineRun = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	cause: RunCause,
	/** when it came up, ISO 8601 */
	at: Schema.String,
	state: Schema.Literals(["running", "finished", "failed", "refused", "skipped"]),
	/** the workspace it ran in */
	workspace: Schema.optional(Schema.String),
	/** why it was refused or skipped, or what the event was: "#212 opened" */
	reason: Schema.optional(Schema.String),
	endedAt: Schema.optional(Schema.String),
})
export type RoutineRun = typeof RoutineRun.Type

export const Routine = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the person it runs as */
	owner: Schema.String,
	ownerName: Schema.String,
	repo: Schema.String,
	name: Schema.String,
	prompt: Schema.String,
	trigger: RoutineTrigger,
	model: Schema.String,
	effort: Effort,
	/** runs in its last workspace while that one is idle, instead of a new branch each time */
	reuse: Schema.Boolean,
	on: Schema.Boolean,
	offReason: Schema.optional(OffReason),
	/** refusals in a row */
	refusals: Schema.Number,
	/** newest first */
	runs: Schema.Array(RoutineRun),
})
export type Routine = typeof Routine.Type

/** What a person typed in the routine form. */
export const RoutineDraft = /* @__PURE__ */ Schema.Struct({
	/** the routine it changes; "" for a new one */
	id: Schema.String,
	repo: Schema.String,
	name: Schema.String,
	prompt: Schema.String,
	kind: Schema.Literals(["Schedule", "Event"]),
	cron: Schema.String,
	on: HostEvent,
	label: Schema.String,
	model: Schema.String,
	effort: Effort,
	reuse: Schema.Boolean,
})
export type RoutineDraft = typeof RoutineDraft.Type

/** One change to a routine. */
export const RoutineAct = /* @__PURE__ */ Schema.Literals(["run", "on", "off", "delete"])
export type RoutineAct = typeof RoutineAct.Type

export const SCHEDULE_PRESETS: ReadonlyArray<{ readonly label: string; readonly cron: string }> = [
	{ label: "Every hour", cron: "0 * * * *" },
	{ label: "Every day at 09:00 UTC", cron: "0 9 * * *" },
	{ label: "Weekdays at 09:00 UTC", cron: "0 9 * * 1-5" },
	{ label: "Mondays at 09:00 UTC", cron: "0 9 * * 1" },
]

export const EVENT_WORDS: Record<HostEvent, string> = {
	pull_request_opened: "A pull request is opened",
	ci_failed: "Checks fail",
	issue_labelled: "An issue gets a label",
}

export const OFF_WORDS: Record<OffReason, string> = {
	owner: "Turned off by its owner.",
	admin: "Turned off by an admin.",
	owner_lost_access: "Off: its owner can no longer change this repository.",
	too_many_refusals: `Off after ${MAX_REFUSALS} refused runs in a row.`,
}

export const CAUSE_WORDS: Record<RunCause, string> = { schedule: "Scheduled", event: "Event", manual: "Run now" }

export const RUN_WORDS: Record<RoutineRun["state"], string> = { running: "Running", finished: "Finished", failed: "Failed", refused: "Refused", skipped: "Skipped" }

/** What starts it, in words. */
export const triggerWords = (t: RoutineTrigger) =>
	t._tag === "Schedule" ? cronWords(t.cron) : t.on === "issue_labelled" && t.label !== "" ? `An issue gets the label “${t.label}”` : EVENT_WORDS[t.on]

/** How a workspace a routine started says so: "Started by routine Morning triage, on its schedule". */
export const startedByWords = (r: { readonly name: string; readonly cause?: RunCause | undefined; readonly event?: string | undefined }) =>
	`Started by routine ${r.name}${r.cause === "schedule" ? ", on its schedule" : r.cause === "event" ? (r.event === undefined ? ", on an event" : `: ${r.event}`) : r.cause === "manual" ? ", run by hand" : ""}`

/** What the agent reads first on an event's run: the event in words made here, never the host's own text. */
export const eventNote = (on: HostEvent, number: number, label = "") =>
	on === "pull_request_opened" ? `This run started because pull request #${number} was opened.`
		: on === "ci_failed" ? `This run started because checks failed on pull request #${number}.`
			: `This run started because issue #${number} was given the label "${label.slice(0, 60)}".`

/** The event, short, for a run's history and the workspace it started: "#512 opened". */
export const eventWords = (on: HostEvent, number: number, label = "") =>
	on === "pull_request_opened" ? `#${number} opened` : on === "ci_failed" ? `Checks failed on #${number}` : `#${number} labelled “${label.slice(0, 60)}”`

/** Whether a routine listening for `trigger` takes this event: same event, and for a label, the same label or any. */
export const takes = (t: RoutineTrigger, on: HostEvent, label = "") =>
	t._tag === "Event" && t.on === on && (on !== "issue_labelled" || t.label === "" || t.label === label)

/** The run in flight, if any. */
export const runningOf = (r: Routine) => r.runs.find((x) => x.state === "running")

/** When a scheduled routine that's on next runs, ISO 8601; null for an event, or one that's off. */
export const nextRunOf = (r: Routine, now: string): string | null => {
	if (!r.on || r.trigger._tag !== "Schedule") return null
	const at = nextCron(r.trigger.cron, Date.parse(now))
	return at === null ? null : new Date(at).toISOString()
}

/** Who may change or run it: its owner. Turning it off or deleting it: its owner or an admin. */
export const mayChange = (r: Routine, person: string) => r.owner === person
export const mayStop = (r: Routine, person: string, admin: boolean) => r.owner === person || admin

/** Why the form can't be saved, or null. */
export const draftProblem = (d: RoutineDraft, now = 0): string | null => {
	if (d.repo === "") return "Choose a repository."
	if (d.name.trim() === "") return "Name the routine."
	if (d.name.trim().length > MAX_NAME) return `Keep the name under ${MAX_NAME} characters.`
	if (d.prompt.trim() === "") return "Say what the agent should do on each run."
	if (d.prompt.length > MAX_PROMPT) return "That prompt is too long."
	if (d.kind === "Schedule") return cronProblem(d.cron, now)
	if (d.label.length > 60) return "Keep the label under 60 characters."
	return null
}

export const emptyDraft = (repo: string, model: string): RoutineDraft => ({
	id: "", repo, name: "", prompt: "", kind: "Schedule", cron: "0 9 * * 1-5", on: "pull_request_opened", label: "", model, effort: "medium", reuse: false,
})

export const draftOf = (r: Routine): RoutineDraft => ({
	id: r.id, repo: r.repo, name: r.name, prompt: r.prompt, kind: r.trigger._tag,
	cron: r.trigger._tag === "Schedule" ? r.trigger.cron : "0 9 * * 1-5",
	on: r.trigger._tag === "Event" ? r.trigger.on : "pull_request_opened",
	label: r.trigger._tag === "Event" ? r.trigger.label : "",
	model: r.model, effort: r.effort, reuse: r.reuse,
})

export const triggerOf = (d: RoutineDraft): RoutineTrigger =>
	d.kind === "Schedule" ? { _tag: "Schedule", cron: d.cron.trim() } : { _tag: "Event", on: d.on, label: d.on === "issue_labelled" ? d.label.trim() : "" }

/**
 * The routine after a run ends. A refusal counts toward turning it off; any other ending clears the
 * count. Skips don't count either way: the last run was still working.
 */
export const afterRun = (r: Routine, run: RoutineRun): Routine => {
	const runs = [run, ...r.runs.filter((x) => x.id !== run.id)].slice(0, MAX_RUNS)
	if (run.state === "skipped" || run.state === "running") return { ...r, runs }
	const refusals = run.state === "refused" ? r.refusals + 1 : 0
	return refusals >= MAX_REFUSALS ? { ...r, runs, refusals, on: false, offReason: "too_many_refusals" } : { ...r, runs, refusals }
}
