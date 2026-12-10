import { Query } from "effect/ui"
import { Schema } from "effect"
import { DelegationSession, type DelegationStep } from "../../../Delegation.core.ts"
import { Actor } from "../../../domain/Actor.ts"
import { HandoffApp, type HandoffAsk, HandoffOffer } from "../../../domain/Handoff.ts"
import type { IssuePullRequest } from "./Issue.ts"

// Handing an issue to an agent in another of the workspace's apps: the code app's agents fix it in a
// repository and open a pull request, which links back here; the support app's agent writes to the
// customers who asked. Your backend asks each connected app what it offers and follows the hand-off
// through its events; the sample service plays the apps below.

export const HandoffTag = Query.Tag("issue-tracker/handoff")

export const HandoffOptions = /* @__PURE__ */ Schema.Struct({ offers: Schema.Array(HandoffOffer), notConnected: Schema.Array(HandoffApp), repositories: Schema.Array(Schema.String) })
export type HandoffOptions = typeof HandoffOptions.Type

/** The latest hand-off: the other app's agent, and its session as it reports it. */
export const HandoffWork = /* @__PURE__ */ Schema.Struct({ agent: Actor, session: DelegationSession })
export type HandoffWork = typeof HandoffWork.Type

export const handoffOffers: ReadonlyArray<HandoffOffer> = [
	{
		app: { id: "code", name: "Code" },
		state: "ok",
		agents: [
			{ id: "builder", name: "Builder", goodAt: "Fixes bugs and opens pull requests", coding: true },
			{ id: "reviewer", name: "Reviewer", goodAt: "Reviews the open pull request and leaves comments", coding: true },
		],
	},
	{ app: { id: "support", name: "Support" }, state: "ok", agents: [{ id: "concierge", name: "Concierge", goodAt: "Writes to the customers who asked", coding: false }] },
	{ app: { id: "docs", name: "Docs" }, state: "unreachable", agents: [] },
]
export const handoffNotConnected: ReadonlyArray<HandoffApp> = [{ id: "chat", name: "Chat" }]
export const handoffRepositories = ["northwind/web", "northwind/platform", "northwind/mobile"]

/** How long the sample agents take over each step, in milliseconds. */
export const HAND_STEP_MS = 4000

/** A hand-off as the sample service keeps it. */
export interface SampleHand {
	readonly hand: string
	readonly ask: HandoffAsk
	readonly agentName: string
	readonly appName: string
	readonly coding: boolean
	readonly startedAt: number
	readonly said: ReadonlyArray<{ readonly at: number; readonly body: string }>
	readonly stoppedAt: number | null
	/** the pull request a coding agent opens */
	readonly pull: number
}

const script = (issue: string, hand: SampleHand) =>
	hand.coding
		? [
			{ now: `Reading ${issue} and its comments`, done: `Got ${issue} from the tracker` },
			{ now: `Cloning ${hand.ask.repository || "the repository"}`, done: `Checked out ${branchOf(issue, hand)}` },
			{ now: "Changing the code", done: "Changed the code and added a test" },
			{ now: "Running the tests", done: "Ran the tests: all pass" },
			{ now: "Opening a pull request", done: `Opened pull request #${hand.pull}` },
		]
		: [
			{ now: `Reading ${issue} and its comments`, done: `Got ${issue} from the tracker` },
			{ now: "Finding the customers who asked", done: "Found 3 customers who asked" },
			{ now: "Writing to them", done: "Wrote to 3 customers" },
		]

const branchOf = (issue: string, hand: SampleHand) => hand.ask.branch || `${hand.agentName.toLowerCase()}/${issue.toLowerCase()}`
const repositoryOf = (hand: SampleHand) => hand.ask.repository || handoffRepositories[0]!

const ended = (issue: string, hand: SampleHand, now: number) => {
	const steps = script(issue, hand)
	const end = hand.stoppedAt ?? now
	const done = Math.max(0, Math.min(steps.length, Math.floor((end - hand.startedAt) / HAND_STEP_MS)))
	return { steps, done, finished: done === steps.length, stopped: hand.stoppedAt !== null && done < steps.length }
}

/** Where the hand-off on `issue` stands at `now`, read as a session: the steps the other app's agent reported. */
export const handSessionAt = (issue: string, hand: SampleHand, now: number): DelegationSession => {
	const { steps, done, finished, stopped } = ended(issue, hand, now)
	const end = hand.stoppedAt ?? now
	const agentSteps = steps.slice(0, done).map((s, i) => ({ at: hand.startedAt + (i + 1) * HAND_STEP_MS, step: { id: `${hand.hand}:${i}`, title: s.done, status: "succeeded" as const } }))
	const said = hand.said.filter((m) => m.at <= end).map((m, i) => ({ at: m.at, step: { id: `${hand.hand}:said:${i}`, title: m.body, status: "succeeded" as const, fromPerson: true } }))
	const ordered: ReadonlyArray<DelegationStep> = [...agentSteps, ...said].sort((a, b) => a.at - b.at).map((s) => s.step)
	const current = steps[done]
	return {
		id: hand.hand,
		status: stopped ? "stopped" : finished ? "succeeded" : done === 0 && now - hand.startedAt < HAND_STEP_MS / 2 ? "queued" : "running",
		...(!stopped && !finished && current !== undefined ? { now: current.now } : {}),
		plan: [],
		steps: ordered,
		...(finished
			? { answer: hand.coding ? `Opened pull request #${hand.pull} in ${repositoryOf(hand)} from ${branchOf(issue, hand)}. It's linked on the issue.` : "Wrote to the 3 customers who asked that it's fixed." }
			: stopped ? { answer: "Stopped before it finished. Nothing was sent." } : {}),
	}
}

/** The pull request a coding agent opened, once it did: it shows with the issue's own. */
export const handPullAt = (issue: string, title: string, hand: SampleHand, now: number): IssuePullRequest | null => {
	if (!hand.coding || !ended(issue, hand, now).finished) return null
	const repository = repositoryOf(hand)
	return {
		id: `pr-${hand.pull}`,
		number: `#${hand.pull}`,
		title,
		href: `https://code.example/${repository}/pull/${hand.pull}`,
		repository,
		head: branchOf(issue, hand),
		base: hand.ask.base || "main",
		state: "open",
		author: `Opened by ${hand.agentName} at ${hand.appName}`,
		diff: { additions: 42, deletions: 9, files: 3 },
		checks: [{ name: "Build", status: "passed", required: true }, { name: "Unit tests", status: "pending", required: true }],
		review: { state: "requested", text: "Waiting for review" },
	}
}

/** "Builder at Code" */
export const handName = (hand: Pick<SampleHand, "agentName" | "appName">) => `${hand.agentName} at ${hand.appName}`
