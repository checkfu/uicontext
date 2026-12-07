import { Query } from "effect/ui"
import type { DelegationSession, DelegationStep } from "../../../Delegation.core.ts"
import type { Actor } from "../../../domain/Actor.ts"

// The agent an issue can be delegated to. The person who delegates stays the assignee: the agent
// works the issue for them, reports its plan and steps on the issue, and takes messages while it
// works. Your backend runs the real session; the sample service plays the one below.

export const agent: Actor = { id: "scout", name: "Scout", kind: "agent" }

export const AgentWorkTag = Query.Tag("issue-tracker/agent-work")

/** How long the sample agent takes over each step, in milliseconds. */
export const STEP_MS = 3000

/** A delegation as the sample service keeps it: when it started, what the person said, and when it was stopped. */
export interface SampleRun {
	readonly session: string
	readonly startedAt: number
	readonly said: ReadonlyArray<{ readonly at: number; readonly body: string }>
	readonly stoppedAt: number | null
	/** the pull request the run opens */
	readonly pull: number
}

const script = (issue: string, pull: number) => [
	{ now: `Reading ${issue} and its comments`, done: `Read ${issue} and its comments`, plan: 0 },
	{ now: "Searching the code for where it happens", done: "Found where it happens", plan: 0 },
	{ now: "Writing a test that shows it", done: "Wrote a failing test", plan: 1 },
	{ now: "Changing the code", done: "Changed the code", plan: 1 },
	{ now: "Running the tests", done: "Ran the tests: all pass", plan: 2 },
	{ now: "Opening a pull request", done: `Opened pull request #${pull}`, plan: 2 },
] as const

const PLAN = ["Reproduce it", "Fix it with a test", "Open a pull request"]

/** The session `run` has reached at `now` (milliseconds). */
export const sessionAt = (issue: string, run: SampleRun, now: number): DelegationSession => {
	const steps = script(issue, run.pull)
	const end = run.stoppedAt ?? now
	const done = Math.max(0, Math.min(steps.length, Math.floor((end - run.startedAt) / STEP_MS)))
	const finished = done === steps.length
	const stopped = run.stoppedAt !== null && !finished
	const agentSteps = steps.slice(0, done).map((s, i) => ({ at: run.startedAt + (i + 1) * STEP_MS, step: { id: `${run.session}:${i}`, title: s.done, status: "succeeded" as const } }))
	const said = run.said.filter((m) => m.at <= end).map((m, i) => ({ at: m.at, step: { id: `${run.session}:said:${i}`, title: m.body, status: "succeeded" as const, fromPerson: true } }))
	const ordered: ReadonlyArray<DelegationStep> = [...agentSteps, ...said].sort((a, b) => a.at - b.at).map((s) => s.step)
	const current = steps[done]
	return {
		id: run.session,
		status: stopped ? "stopped" : finished ? "succeeded" : done === 0 && now - run.startedAt < STEP_MS / 2 ? "queued" : "running",
		...(!stopped && !finished && current !== undefined ? { now: current.now } : {}),
		plan: PLAN.map((label, i) => {
			const last = steps.findLastIndex((s) => s.plan === i)
			const first = steps.findIndex((s) => s.plan === i)
			return { id: `${run.session}:plan:${i}`, label, status: done > last ? "done" : done >= first && !stopped ? "in-progress" : "not-started" }
		}),
		steps: ordered,
		...(finished
			? { answer: `Opened pull request #${run.pull} with the fix and a test that covers it. It's ready for your review.` }
			: stopped ? { answer: "Stopped before the fix. Nothing was pushed." } : {}),
	}
}
