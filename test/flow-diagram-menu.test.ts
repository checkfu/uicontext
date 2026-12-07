import { HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { type FlowStep, ROOT, FlowDiagram, FlowDiagramEvents, type FlowDiagramProps } from "../src/FlowDiagram.ts"
import { RunDetail, RunDetailEvents, RunHistory, RunHistoryEvents, type RunSummary } from "../src/Runs.ts"

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const steps: ReadonlyArray<FlowStep> = [
	{ id: "t", kind: "trigger", number: "1", title: "New form response", status: "ready" },
	{ id: "a", kind: "action", number: "2", title: "Create contact", status: "ready" },
	{
		id: "p", kind: "paths", number: "3", title: "Split", status: "ready",
		paths: [
			{ id: "pa", label: "Big", condition: "Size is more than 200", status: "ready", steps: [{ id: "x", kind: "action", number: "3A.1", title: "Post", status: "attention", statusText: "Fill in Message" }] },
			{ id: "pb", label: "Else", status: "attention", steps: [] },
		],
	},
	{ id: "off", kind: "action", number: "4", title: "Add row", disabled: true, status: "attention" },
]
const props: FlowDiagramProps = { id: "w", label: "Lead intake", steps, can: ["add", "move", "remove", "duplicate", "disable"] }

describe("FlowDiagram's step menu, problems and folding", () => {
	it("duplicates, turns off and moves a step from its menu", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(FlowDiagram, props)
			s.send({ _tag: "PickedStepMenu", step: "a", value: "duplicate" }).emitted(FlowDiagramEvents.RequestedDuplicate({ step: "a" }))
			s.send({ _tag: "PickedStepMenu", step: "a", value: "off" }).emitted(FlowDiagramEvents.RequestedDisable({ step: "a", disabled: true }))
			s.send({ _tag: "PickedStepMenu", step: "a", value: "down" }).emitted(FlowDiagramEvents.RequestedMove({ path: ROOT, from: 1, to: 2 }))
			// the trigger stays first
			s.send({ _tag: "PickedStepMenu", step: "a", value: "up" })
			s.send({ _tag: "PickedStepMenu", step: "t", value: "duplicate" })
			s.send({ _tag: "PickedStepMenu", step: "a", value: "remove" })
			expect(s.model.confirming).toBe("a")
		})))

	it("walks the steps and paths that need setup, skipping steps turned off, and unfolds paths to reach one", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(FlowDiagram, props)
			s.send({ _tag: "ClickedCollapse", step: "p", collapsed: true })
			s.send({ _tag: "ClickedNextProblem" }).emitted(FlowDiagramEvents.RequestedSelect({ step: "x" }))
			expect(s.model.collapsed).toEqual([])
			s.resolve(HtmlCommand.Focus, { found: true })
			s.props({ ...props, selected: "x" })
			s.send({ _tag: "ClickedNextProblem" }).emitted(FlowDiagramEvents.RequestedSelectPath({ path: "pb" }))
			s.send({ _tag: "ClickedAddPath", step: "p" }).emitted(FlowDiagramEvents.RequestedAddPath({ step: "p" }))
		})))

	it("gives a step that can fail an error handler, draws it, and takes it away", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(FlowDiagram, props)
			s.send({ _tag: "PickedStepMenu", step: "a", value: "handler" }).emitted(FlowDiagramEvents.RequestedHandler({ step: "a", on: true }))
			// a trigger or a paths step can't fail on its own; a step with no handler has none to take away
			s.send({ _tag: "ClickedHandler", step: "t", on: true }).send({ _tag: "ClickedHandler", step: "p", on: true }).send({ _tag: "ClickedHandler", step: "a", on: false })
			expect(s.current.emitted).toEqual([])
			const handled = steps.map((x) => (x.id === "a" ? { ...x, paths: [{ id: "ah", label: "If it fails", steps: [{ id: "tell", kind: "action" as const, number: "2E.1", title: "Tell the team", status: "ready" as const }] }] } : x))
			s.props({ ...props, steps: handled })
			s.send({ _tag: "ClickedHandler", step: "a", on: true })
			expect(s.current.emitted).toEqual([])
			s.send({ _tag: "PickedStepMenu", step: "a", value: "unhandle" }).emitted(FlowDiagramEvents.RequestedHandler({ step: "a", on: false }))
			const { html } = yield* HtmlServer.renderToHtml(FlowDiagram, { ...props, steps: handled })
			expect(html).toContain("If it fails")
			expect(html).toContain("Hide the error handler")
			expect(html).toContain("Tell the team")
		})))

	it("says what needs setup, marks a step turned off, and hides folded paths", () =>
		Effect.runPromise(Effect.gen(function* () {
			const { html } = yield* HtmlServer.renderToHtml(FlowDiagram, props)
			expect(html).toContain("5 steps · 2 need setup")
			expect(html).toContain('aria-label="4. Action, Add row, Off"')
			expect(html).toContain("Size is more than 200")
			expect(html).toContain('aria-label="Add a path to 3. Split"')
		})))
})

const runs: ReadonlyArray<RunSummary> = [
	{ id: "r3", title: "Lead intake", status: "failed", startedAt: "2026-11-30T10:00:00Z", can: ["replay", "replayFromStep", "delete"], sideEffects: true },
	{ id: "r2", title: "Lead intake", status: "succeeded", startedAt: "2026-11-29T10:00:00Z", can: ["delete"] },
	{ id: "r1", title: "Lead intake", status: "succeeded", startedAt: "2026-11-28T10:00:00Z", can: ["delete"] },
]

describe("Run history filters and run fixes", () => {
	it("filters by outcome and asks for older runs", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(RunHistory, { runs, status: "ready", label: "Runs", timeZone: "UTC", selectable: true, more: true })
			s.send({ _tag: "ClickedFilter", filter: "failed" })
			s.send({ _tag: "ToggledAll", checked: true })
			expect(s.model.checked).toEqual(["r3"])
			s.send({ _tag: "ClickedMore" }).emitted(RunHistoryEvents.RequestedMore())
		})))

	it("replays from a step after confirming side effects, and asks for a failed step's fix", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(RunDetail, {
				run: runs[0]!, timeZone: "UTC",
				steps: [
					{ id: "form", title: "1. Form", status: "succeeded" },
					{ id: "mail", title: "2. Send email", status: "failed", reason: "The sign-in expired.", fix: { label: "Reconnect Mail" } },
				],
			})
			s.send({ _tag: "PickedReplayFrom", step: "mail" })
			expect(s.model.confirming?.step).toBe("mail")
			s.send({ _tag: "ConfirmedReplay" }).emitted(RunDetailEvents.RequestedReplayFromStep({ id: "r3", step: "mail" }))
			s.send({ _tag: "ClickedFix", step: "mail" }).emitted(RunDetailEvents.RequestedFix({ id: "r3", step: "mail" }))
			s.send({ _tag: "ClickedFix", step: "form" })
		})))
})
