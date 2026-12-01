import { UiSchema } from "@effect/ui"
import { Html, HtmlServer } from "@effect/ui/html"
import { Story, TestHost } from "@effect/ui/testing"
import { Effect, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import {
	type CanvasStep,
	ROOT,
	WorkflowCanvas,
	WorkflowCanvasEvents,
	type WorkflowCanvasProps,
} from "../src/kit/Canvas.ts"
import { agentPage, run } from "./kitHarness.ts"

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const steps: ReadonlyArray<CanvasStep> = [
	{ id: "t", kind: "trigger", number: "1", title: "New form response", app: "Forms" },
	{ id: "a", kind: "action", number: "2", title: "Create contact", app: "CRM", status: "attention" },
	{ id: "b", kind: "action", number: "3", title: "Send email", app: "Mail" },
	{
		id: "p",
		kind: "paths",
		number: "4",
		title: "Split",
		paths: [
			{ id: "pa", label: "A", steps: [{ id: "x", kind: "action", title: "Post", app: "Chat" }] },
			{ id: "pb", label: "B", steps: [] },
		],
	},
]
const props: WorkflowCanvasProps = { id: "w", label: "Lead flow", steps, selected: "a", can: ["add", "move", "remove"] }

describe("WorkflowCanvas", () => {
	it("selects, adds and moves within a sequence, and keeps the trigger first", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(WorkflowCanvas, props)
				s.send({ _tag: "ClickedStep", step: "b" }).emitted(WorkflowCanvasEvents.RequestedSelect({ step: "b" }))
				s.send({ _tag: "ClickedAdd", path: ROOT, index: 2 }).emitted(WorkflowCanvasEvents.RequestedAdd({ path: ROOT, index: 2 }))
				s.send({ _tag: "ClickedAdd", path: "pb", index: 0 }).emitted(WorkflowCanvasEvents.RequestedAdd({ path: "pb", index: 0 }))
				s.send({ _tag: "ClickedAdd", path: ROOT, index: 0 })
				s.send({ _tag: "MovedStep", path: ROOT, from: 2, to: 1 }).emitted(
					WorkflowCanvasEvents.RequestedMove({ path: ROOT, from: 2, to: 1 }),
				)
				s.send({ _tag: "MovedStep", path: ROOT, from: 1, to: 0 })
			}),
		))

	it("removes only after a confirmation, never the trigger, and stops adding at the limit", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(WorkflowCanvas, props)
				s.send({ _tag: "ClickedRemove", step: "t" })
				expect(s.model.confirming).toBeNull()
				s.send({ _tag: "ClickedRemove", step: "x" })
				expect(s.model.confirming).toBe("x")
				s.send({ _tag: "ConfirmedRemove" }).emitted(WorkflowCanvasEvents.RequestedRemove({ step: "x" }))
				const full = yield* Story.make(WorkflowCanvas, { ...props, maxSteps: 5 })
				full.send({ _tag: "ClickedAdd", path: ROOT, index: 2 })
				const ro = yield* Story.make(WorkflowCanvas, {
					...props,
					readOnly: { notice: { tone: "neutral", text: "You're viewing the published version." }, editLabel: "Edit" },
				})
				ro.send({ _tag: "ClickedAdd", path: ROOT, index: 2 }).send({ _tag: "ClickedRemove", step: "a" })
				ro.send({ _tag: "ClickedEdit" }).emitted(WorkflowCanvasEvents.RequestedEdit())
			}),
		))

	it("rechecks step permissions in the reducer and keeps each permission independent", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(WorkflowCanvas, props)
				const restricted = {
					...props,
					steps: steps.map((step) =>
						step.id === "a" ? { ...step, canMove: false } : step.id === "b" ? { ...step, canRemove: false } : step,
					),
				}
				s.send({ _tag: "ClickedRemove", step: "b" })
				expect(s.model.confirming).toBe("b")
				s.props(restricted).send({ _tag: "ConfirmedRemove" })
				expect(s.model.confirming).toBeNull()
				s.send({ _tag: "ClickedRemove", step: "b" })
				expect(s.model.confirming).toBeNull()
				s.send({ _tag: "MovedStep", path: ROOT, from: 1, to: 2 })
				s.send({ _tag: "MovedStep", path: ROOT, from: 1.5, to: 2 })
				s.send({ _tag: "MovedStep", path: ROOT, from: 2, to: 1 }).emitted(
					WorkflowCanvasEvents.RequestedMove({ path: ROOT, from: 2, to: 1 }),
				)
				s.send({ _tag: "ClickedStep", step: "b" }).emitted(WorkflowCanvasEvents.RequestedSelect({ step: "b" }))
				s.send({ _tag: "ClickedRemove", step: "a" }).send({ _tag: "ConfirmedRemove" }).emitted(
					WorkflowCanvasEvents.RequestedRemove({ step: "a" }),
				)
			}),
		))

	it("renders steps as buttons with handles, paths side by side, and add buttons named by place", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(WorkflowCanvas, props)
				expect(html).toContain('aria-label="Action 2. Create contact, Needs setup"')
				expect(html).toContain('aria-pressed="true"')
				expect(html).toContain('aria-label="Move 3. Send email"')
				// how to move is a tooltip that describes the handle, not a title
				expect(html).not.toContain('title="Drag, or press to move with the arrow keys"')
				expect(html).toMatch(/role="tooltip"[^>]*>Drag, or press to move with the arrow keys</u)
				expect(html).not.toContain('aria-label="Move 1. New form response"')
				expect(html).toContain('aria-label="Add a step after 2. Create contact"')
				expect(html).toContain('aria-label="Add a step after B"')
				expect(html).toContain('aria-label="Remove 3. Send email"')
				expect(html).not.toContain('aria-label="Remove 1. New form response"')
				expect(html).not.toContain('aria-label="Add a step after 4. Split"')
			}),
		))
})

// A page that owns the steps, as an app would.
const PageMessage = UiSchema.TaggedEnum({
	Moved: { from: Schema.Number, to: Schema.Number },
	Removed: { step: Schema.String },
})
const withLockedSteps = (items: ReadonlyArray<CanvasStep>, lock: "one" | "all" | undefined): ReadonlyArray<CanvasStep> =>
	items.map((step) =>
		lock === "all" || (lock === "one" && step.id === "b")
			? {
					...step,
					canMove: false,
					canRemove: false,
					paths: step.paths?.map((path) => ({ ...path, steps: withLockedSteps(path.steps, lock) })),
				}
			: step,
	)
const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ locked: Schema.optional(Schema.Literals(["one", "all"])) }),
	model: Schema.Array(Schema.String),
	message: PageMessage,
}).make({
	init: () => steps.map((s) => s.id),
	update: {
		Moved: ($, { from, to }) => {
			const next = [...$.model]
			next.splice(to, 0, ...next.splice(from, 1))
			return next
		},
		Removed: ($, { step }) => $.model.filter((id) => id !== step),
	},
	view: (h, ids) =>
		h.div.children(
			WorkflowCanvas(h, {
				props: {
					...props,
					steps: withLockedSteps(ids.flatMap((id) => steps.filter((step) => step.id === id)), h.props.locked),
				},
				onEmit: {
					RequestedSelect: () => PageMessage.Moved({ from: 0, to: 0 }),
					RequestedAdd: () => PageMessage.Moved({ from: 0, to: 0 }),
					RequestedMove: ({ from, to }) => PageMessage.Moved({ from, to }),
					RequestedRemove: ({ step }) => PageMessage.Removed({ step }),
					RequestedEdit: () => PageMessage.Moved({ from: 0, to: 0 }),
				},
			}),
			h.output.children(ids.join(",")),
		),
})

describe("WorkflowCanvas's agent contract", () => {
	it("reads the outline, moves a step, and removes one against the named target", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["WorkflowCanvas.*"])
				const snap = yield* page.snapshot()
				expect(snap.components[0].state.outline[1]).toBe("2 Action: Create contact (CRM) [attention] #a")
				const bad = yield* page.act({ id: "canvas:w", action: "MovedStep", input: { path: ROOT, from: 2, to: 0 } })
				expect(bad.results[0].error).toContain("trigger stays first")
				const moved = yield* page.act({ id: "canvas:w", action: "MovedStep", input: { path: ROOT, from: 2, to: 1 } })
				expect(moved.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(page.root.text()).toContain("t,b,a,p")
				const removed = yield* page.act(
					{ id: "canvas:w", action: "ClickedRemove", input: { step: "a" } },
					{ id: "canvas:w", action: "ConfirmedRemove", target: { step: "a", title: "Create contact" } },
				)
				expect(removed.results.map((r: { error?: string }) => r.error)).toEqual([undefined, undefined])
				yield* TestHost.settle
				expect(page.root.text()).toContain("t,b,p")
			}),
		))
	it("rejects protected targets and advertises edits only when a valid step exists", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, { locked: "one" }, ["WorkflowCanvas.*"])
				const rejectedMove = yield* page.act({ id: "canvas:w", action: "MovedStep", input: { path: ROOT, from: 2, to: 1 } })
				expect(rejectedMove.results[0].error).toContain("can't be moved")
				const rejectedRemove = yield* page.act({ id: "canvas:w", action: "ClickedRemove", input: { step: "b" } })
				expect(rejectedRemove.results[0].error).toContain("can't be removed")
				yield* TestHost.settle
				expect(page.root.text()).toContain("t,a,b,p")
				const moved = yield* page.act({ id: "canvas:w", action: "MovedStep", input: { path: ROOT, from: 1, to: 2 } })
				expect(moved.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(page.root.text()).toContain("t,b,a,p")

				const lockedPage = yield* agentPage(Page, { locked: "all" }, ["WorkflowCanvas.*"])
				const snap = yield* lockedPage.snapshot()
				expect(snap.components[0].actions.map((action: { name: string }) => action.name).sort()).toEqual(["ClickedAdd", "ClickedStep"])
			}),
		))
})
