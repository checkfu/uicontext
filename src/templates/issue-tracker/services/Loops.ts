import { Context, Effect, Layer, Ref } from "effect"
import { sampleClock } from "../../shared/clock.ts"
import { roundTrip, sampleTime } from "../../shared/sample.ts"
import { formatCount } from "../../../domain/Format.ts"
import type { Item } from "../../../domain/Record.ts"
import { IssueRefused, me } from "../domain/Issue.ts"
import { teamOf } from "../domain/Workspace.ts"
import { blankLoop, chooseOn, type IssueLoops, issueLoops, type Loop, type LoopChange, type LoopRun, loopProblem, type Loops as LoopBook, matches, startsMatching } from "../domain/Loops.ts"
import { Credits, CreditsLive } from "./Credits.ts"
import { Issues, IssuesLive } from "./Issues.ts"

// Loops: agents that work on their own in the tracker (../domain/Loops.ts). The service keeps the
// loops and their runs and answers each change; a refusal is a sentence the page shows. An issue loop
// starts the moment an edit makes an issue match it, once per issue. Every run draws on the owner's
// credits first.
//
// To run real agents, implement `Loops` over your backend and point `LoopsLive` at it.

export class Loops extends Context.Service<Loops, {
	readonly state: Effect.Effect<LoopBook>
	/** what ran on an issue, and the loops watching it */
	readonly onIssue: (issue: string) => Effect.Effect<IssueLoops, IssueRefused>
	/** a change to a loop, or a run started; a new loop's id comes back */
	readonly change: (change: LoopChange) => Effect.Effect<string, IssueRefused>
}>()("issue-tracker/Loops") {
	/**
	 * In memory. A run here finishes at once: an issue loop looks at the issues that match it now,
	 * any other says what it would do. The seed keeps one failed run, to run again.
	 */
	static readonly sample = Layer.effect(Loops, Effect.gen(function* () {
		const issues = yield* Issues
		const credits = yield* Credits
		const time = yield* sampleTime
		const state = yield* Ref.make<LoopBook & { readonly n: number }>({ ...seedLoops(time.instant), n: 0 })
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const find = (id: string) => Effect.flatMap(Ref.get(state), (s) => {
			const loop = s.loops.find((l) => l.id === id)
			return loop === undefined ? Effect.fail(new IssueRefused({ reason: "That loop is gone." })) : Effect.succeed(loop)
		})
		const put = (loop: Loop) => Ref.update(state, (s) => ({ ...s, loops: s.loops.map((l) => (l.id === loop.id ? loop : l)) }))
		// an edit publishes the next version
		const publish = (loop: Loop) => put({ ...loop, version: loop.version + 1 })
		/** a run, after its owner's credits admit it; refused, it fails and says why */
		const start = (loop: Loop, cause: string, on?: Item) => Effect.gen(function* () {
			const at = yield* now
			const refusal = yield* credits.spend({ feature: "loop", person: loop.owner }).pipe(Effect.as(null), Effect.catch((e) => Effect.succeed(e.reason)))
			const note = refusal !== null ? refusal
				: on !== undefined ? `Followed its instructions on ${on.id}.`
				: loop.trigger === "issue" ? yield* Effect.map(issues.list.pipe(Effect.orElseSucceed(() => [])), (all) => {
					const matching = all.filter((i) => matches(loop, i))
					return matching.length === 0 ? "No issue matches it now." : `Looked at ${formatCount(matching.length, "matching issue")}: ${matching.slice(0, 3).map((i) => i.id).join(", ")}${matching.length > 3 ? "…" : ""}.`
				})
				: `Did what it says, in ${loop.scope === "workspace" ? "the workspace" : (teamOf(loop.scope)?.name ?? loop.scope)}.`
			const s = yield* Ref.updateAndGet(state, (s) => ({ ...s, n: s.n + 1 }))
			const run: LoopRun = { id: `run-${s.n}`, loop: loop.id, version: loop.version, status: refusal === null ? "succeeded" : "failed", cause, note, at, ...(on === undefined ? {} : { issue: on.id }) }
			yield* Ref.update(state, (s) => ({ ...s, runs: [run, ...s.runs] }))
			return run.id
		})
		// an edit that makes an issue match a loop starts it there, once per issue
		const fired = yield* Ref.make<ReadonlySet<string>>(new Set())
		yield* issues.afterWrite((issue, before) => Effect.gen(function* () {
			const { loops } = yield* Ref.get(state)
			for (const loop of loops.filter((l) => startsMatching(l, issue, before))) {
				const key = `${loop.id}:${issue.id}`
				if ((yield* Ref.get(fired)).has(key)) continue
				yield* Ref.update(fired, (all) => new Set([...all, key]))
				yield* start(loop, `${issue.id} matched`, issue)
			}
		}))
		return {
			state: roundTrip(Effect.map(Ref.get(state), ({ loops, runs }) => ({ loops, runs }))),
			onIssue: (id) => roundTrip(Effect.gen(function* () {
				const issue = (yield* issues.get(id).pipe(Effect.mapError(() => new IssueRefused({ reason: "That issue is gone." })))).issue
				return issueLoops(yield* Ref.get(state), issue)
			})),
			change: (change) => roundTrip(Effect.gen(function* () {
				switch (change._tag) {
					case "Create": {
						const problem = loopProblem(change.name, change.instructions)
						if (problem !== null) return yield* new IssueRefused({ reason: problem })
						const s = yield* Ref.updateAndGet(state, (s) => ({ ...s, n: s.n + 1 }))
						const loop = blankLoop(`loop-${s.n}`, me.id, change.name, change.instructions)
						yield* Ref.update(state, (s) => ({ ...s, loops: [...s.loops, loop] }))
						return loop.id
					}
					case "Save": {
						const loop = yield* find(change.id)
						const name = change.name?.trim() ?? loop.name
						const instructions = change.instructions?.trim() ?? loop.instructions
						const problem = loopProblem(name, instructions)
						if (problem !== null) return yield* new IssueRefused({ reason: problem })
						yield* publish({ ...loop, name, instructions })
						return loop.id
					}
					case "Choose": {
						const loop = yield* find(change.id)
						const next = chooseOn(loop, change.choice, change.value)
						if (next === null) return yield* new IssueRefused({ reason: "That isn't one of the choices." })
						yield* publish(next)
						return loop.id
					}
					case "Allow": {
						const loop = yield* find(change.id)
						yield* publish({ ...loop, [change.tool]: change.on })
						return loop.id
					}
					case "Pause": {
						const loop = yield* find(change.id)
						yield* put({ ...loop, paused: change.paused })
						return loop.id
					}
					case "Run": {
						const loop = yield* find(change.id)
						if (loop.paused) return yield* new IssueRefused({ reason: "Run now isn't available while the loop is paused." })
						return yield* start(loop, "Run now")
					}
					case "Retry": {
						const run = (yield* Ref.get(state)).runs.find((r) => r.id === change.run)
						if (run === undefined) return yield* new IssueRefused({ reason: "That run is gone." })
						if (run.status !== "failed") return yield* new IssueRefused({ reason: "Only a failed run can run again." })
						const loop = yield* find(run.loop)
						if (loop.paused) return yield* new IssueRefused({ reason: "Resume the loop to run it again." })
						const on = run.issue === undefined ? undefined : yield* issues.get(run.issue).pipe(Effect.map((d): Item | undefined => d.issue), Effect.orElseSucceed(() => undefined))
						return yield* start(loop, `Again: ${run.cause}`, on)
					}
					case "Delete": {
						yield* find(change.id)
						yield* Ref.update(state, (s) => ({ ...s, loops: s.loops.filter((l) => l.id !== change.id) }))
						return change.id
					}
				}
			})),
		}
	}))
}

export const LoopsLive = Loops.sample.pipe(Layer.provide(Layer.mergeAll(IssuesLive, CreditsLive)))

/** Two loops a team starts with: a weekly sweep of triage, and one that follows urgent bugs. */
export const seedLoops = (instant: (iso: string) => string): LoopBook => ({
	loops: [
		{
			id: "triage-sweep", name: "Triage sweep", owner: "kwame", scope: "workspace", trigger: "schedule", every: 168, priority: "any", label: "any",
			instructions: "Every Monday, find issues in triage older than a week. Suggest an owner and a priority for each, and say why in a comment.",
			outside: false, code: false, paused: false, version: 3,
		},
		{
			id: "steps", name: "Ask for steps", owner: "priya", scope: "web", trigger: "issue", every: 24, priority: "any", label: "bug",
			instructions: "When a bug arrives without steps to reproduce, ask the reporter for them in a comment, and link any issue that looks like the same bug.",
			outside: false, code: true, paused: false, version: 1,
		},
	],
	runs: [
		{ id: "seed-3", loop: "steps", version: 1, status: "failed", cause: "WEB-40 matched", issue: "WEB-40", note: "Couldn't reach the repository to look for the same bug.", at: instant("2026-11-30T10:12:00.000Z") },
		{ id: "seed-2", loop: "triage-sweep", version: 3, status: "succeeded", cause: "Schedule", note: "Suggested owners for 4 issues in triage.", at: instant("2026-11-30T09:00:00.000Z") },
		{ id: "seed-1", loop: "triage-sweep", version: 2, status: "succeeded", cause: "Schedule", note: "Suggested owners for 6 issues in triage.", at: instant("2026-11-23T09:00:00.000Z") },
	],
})
