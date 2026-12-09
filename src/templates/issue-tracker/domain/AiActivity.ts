import { Query } from "effect/ui"
import { Schema } from "effect"
import { Value } from "../../../domain/Record.ts"

// What the AI changed in the workspace, by the run that changed it: Ask, an agent session, a triage suggestion
// taken on its own, a loop. Each change keeps the value before and after, so a person can put it back, one change
// or a whole run, unless someone edited the field since: a revert never undoes a person's newer edit. A write that
// would touch many issues at once waits as a held write until a person approves or declines it. Each run takes a
// thumbs up or down, so the people tuning the AI hear what helped.

export const AiActivityTag = Query.Tag("issue-tracker/ai-activity")

export const aiFeatures = [
	{ value: "ask", label: "Ask" },
	{ value: "agent", label: "Agent session" },
	{ value: "triage", label: "Triage" },
	{ value: "loop", label: "Loop" },
] as const
export const AiFeature = /* @__PURE__ */ Schema.Literals(["ask", "agent", "triage", "loop"])
export type AiFeature = typeof AiFeature.Type
export const featureLabel = (feature: AiFeature) => aiFeatures.find((f) => f.value === feature)?.label ?? feature

/** applied: still as the AI left it; reverted: a person put it back; edited: someone changed it since, so it stays */
export const ChangeStage = /* @__PURE__ */ Schema.Literals(["applied", "reverted", "edited"])
export type ChangeStage = typeof ChangeStage.Type

export const AiChange = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	run: Schema.String,
	issue: Schema.String,
	field: Schema.String,
	before: Value,
	after: Value,
	stage: ChangeStage,
	/** who put it back, or who edited over it */
	by: Schema.optional(Schema.String),
})
export type AiChange = typeof AiChange.Type

export const Rating = /* @__PURE__ */ Schema.Literals(["up", "down"])
export type Rating = typeof Rating.Type

export const AiRun = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	feature: AiFeature,
	/** who the AI acted for */
	asker: Schema.String,
	/** what made it: the agent or the client's name */
	client: Schema.String,
	summary: Schema.String,
	at: Schema.String,
	rating: Schema.optional(Rating),
})
export type AiRun = typeof AiRun.Type

export const HeldStage = /* @__PURE__ */ Schema.Literals(["waiting", "approved", "declined"])
export const HeldWrite = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	feature: AiFeature,
	asker: Schema.String,
	client: Schema.String,
	summary: Schema.String,
	/** why it waits: "Changes 6 issues at once" */
	why: Schema.String,
	issues: Schema.Array(Schema.String),
	field: Schema.String,
	value: Value,
	at: Schema.String,
	stage: HeldStage,
	by: Schema.optional(Schema.String),
})
export type HeldWrite = typeof HeldWrite.Type

/** A change as the page shows it: the issue's title and both values in words. */
export const ShownChange = /* @__PURE__ */ Schema.Struct({
	...AiChange.fields,
	title: Schema.String,
	label: Schema.String,
	from: Schema.String,
	to: Schema.String,
})
export type ShownChange = typeof ShownChange.Type

export const ShownRun = /* @__PURE__ */ Schema.Struct({ ...AiRun.fields, changes: Schema.Array(ShownChange) })
export type ShownRun = typeof ShownRun.Type

export const AiActivity = /* @__PURE__ */ Schema.Struct({ runs: Schema.Array(ShownRun), held: Schema.Array(HeldWrite) })
export type AiActivity = typeof AiActivity.Type

/** The log the service keeps. */
export interface AiLog {
	readonly runs: ReadonlyArray<AiRun>
	readonly changes: ReadonlyArray<AiChange>
	readonly held: ReadonlyArray<HeldWrite>
}

export const sameValue = (a: Value | undefined, b: Value | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** How many of a run's changes can still be put back. */
export const openChanges = (run: { readonly changes: ReadonlyArray<{ readonly stage: ChangeStage }> }) =>
	run.changes.filter((c) => c.stage === "applied").length

export const stageWord = (stage: ChangeStage) => (stage === "applied" ? "Applied" : stage === "reverted" ? "Put back" : "Edited since")

export type ShowFilter = "all" | "open" | "reverted"
export const showFilters = [
	{ value: "all", label: "Everything" },
	{ value: "open", label: "Can be put back" },
	{ value: "reverted", label: "Put back" },
] as const

/** Runs by feature, and by whether their changes can still be put back; the newest first. */
export const filterRuns = <R extends { readonly feature: AiFeature; readonly at: string; readonly changes: ReadonlyArray<{ readonly stage: ChangeStage }> }>(
	runs: ReadonlyArray<R>, feature: string, show: ShowFilter,
): ReadonlyArray<R> =>
	runs
		.filter((r) => feature === "all" || r.feature === feature)
		.filter((r) => show === "all" || (show === "open" ? openChanges(r) > 0 : r.changes.some((c) => c.stage === "reverted")))
		.toSorted((a, b) => b.at.localeCompare(a.at))

/** What a revert came to, in one line. */
export const revertSaid = (put: number, kept: number) =>
	put === 0 ? (kept === 1 ? "Not put back: someone edited it since." : `Not put back: all ${kept} were edited since.`)
		: kept === 0 ? (put === 1 ? "Put back." : `Put back ${put} changes.`)
		: `Put back ${put}. ${kept} edited since ${kept === 1 ? "stays" : "stay"}.`

/** "Agent session · Scout for Kwame Asare": the client only when it says more than the feature. */
export const byline = (run: { readonly feature: AiFeature; readonly client: string; readonly asker: string }) => {
	const feature = featureLabel(run.feature)
	return run.client === feature ? `${feature} for ${run.asker}` : `${feature} · ${run.client} for ${run.asker}`
}
