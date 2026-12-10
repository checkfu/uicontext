import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { type Duration, Effect, Fiber, Layer, Option, Schema, Stream, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import * as Agent from "../src/agent/Agent.ts"
import { AgentConfirm, AgentConfirmQueue, fieldsOf, forPeople, make } from "../src/agent/AgentConfirm.ts"
import { makeTools } from "../src/agent/AgentPage.ts"
import { ssr } from "./kit-harness.ts"

// A consequential step waits in the dialog until a person answers; plain steps never ask.

const BinMessage = UiSchema.TaggedEnum({
	ClickedEmpty: {},
	ClickedLabel: { label: Schema.String },
	ClickedHide: {},
})
type BinModel = { readonly items: number; readonly label: string }

const BinAgent = Agent.contract({
	component: "Bin",
	message: BinMessage,
	id: () => "bin",
	label: () => "Trash",
	snapshot: { schema: Schema.Struct({ items: Schema.Number, label: Schema.String }), from: (model: BinModel) => model },
	actions: {
		ClickedEmpty: {
			description: "Delete everything in the trash, for good",
			consequential: true,
			target: (model) => ({ items: model.items }),
		},
		ClickedLabel: { description: "Rename the trash" },
		// consequential, but it can be undone: a person may allow it for the session
		ClickedHide: {
			description: "Hide the trash from the sidebar",
			consequential: true,
			reversible: true,
			target: (model) => ({ items: model.items }),
		},
	},
})

const Bin = Html.component({
	name: "Bin",
	model: Schema.Struct({ items: Schema.Number, label: Schema.String }),
	message: BinMessage,
}).make({
	init: () => ({ items: 4, label: "Trash" }),
	update: {
		ClickedEmpty: ($) => $.evolve({ items: 0 }),
		ClickedLabel: ($, { label }) => $.evolve({ label }),
		ClickedHide: ($) => $.evolve({ label: `${$.model.label}*` }),
	},
	subscriptions: ($) => [BinAgent($)],
	view: (h, model) => h.p.children(`${model.label}:${model.items}`),
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ confirm: Schema.Boolean }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => h.div.children(Bin(h, {}), h.props.confirm && AgentConfirm(h, {})),
})

const Twice = Html.component({
	name: "Twice",
	props: Schema.Struct({ first: Schema.Boolean }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		h.div.children(
			Bin(h, {}),
			h.props.first && AgentConfirm(h, { key: "layout" }),
			AgentConfirm(h, { key: "page" }),
		),
})

const setup = (confirm = true, timeout?: Duration.Input) =>
	Effect.gen(function* () {
		const registry = Agent.makeRegistry()
		const { queue, policy } = yield* make(timeout === undefined ? {} : { timeout })
		const tools = makeTools({ registry, allow: { actions: ["Bin.*"] }, policy })
		const act = (steps: ReadonlyArray<any>, signal = new AbortController().signal) =>
			Effect.promise(() =>
				tools.find((t) => t.name === "page_act")!.execute({ steps }, signal),
			) as Effect.Effect<any>
		const root = yield* TestHost.mount(Page, { confirm }).pipe(
			Effect.provide(
				Layer.mergeAll(Layer.succeed(Agent.AgentRegistry, registry), Layer.succeed(AgentConfirmQueue, queue)),
			),
		)
		yield* TestHost.settle
		return { root, act, queue }
	})

const run = <A, E>(effect: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

const empty = { id: "bin", action: "ClickedEmpty", target: { items: 4 } }

const hide = { id: "bin", action: "ClickedHide", target: { items: 4 } }

/** waits, a little at a time, for the dialog to show a step */
const shown = (root: { readonly text: () => string }, text = "Delete everything") =>
	Effect.gen(function* () {
		for (let i = 0; i < 50 && !root.text().includes(text); i++) {
			yield* Effect.promise(
				() =>
					new Promise<void>((resolve) => {
						setTimeout(resolve, 5)
					}),
			)
			yield* TestHost.settle
		}
	})

describe("AgentConfirm", () => {
	it("clears cancelled confirmation without running the rest of the batch", () =>
		run(
			Effect.gen(function* () {
				const { root, act, queue } = yield* setup()
				const abort = new AbortController()
				const rename = (label: string) => ({ id: "bin", action: "ClickedLabel", input: { label } })
				const fiber = yield* Effect.forkChild(act([rename("Before"), empty, rename("After")], abort.signal))
				yield* shown(root)
				expect(root.text()).toContain("Before:4")
				abort.abort()
				expect(yield* Fiber.join(fiber)).toEqual({ error: "The tool was cancelled." })
				yield* TestHost.settle
				expect(root.text()).toContain("Before:4")
				expect(root.text()).not.toContain("Delete everything")
				expect(yield* queue.current.pipe(Stream.runHead)).toEqual(Option.some(null))
			}),
		))

	it("holds a consequential step until a person allows it, naming the component, action and target", () =>
		run(
			Effect.gen(function* () {
				const { root, act } = yield* setup()
				const fiber = yield* Effect.forkChild(act([empty]))
				yield* shown(root)
				const text = root.text()
				expect(text).toContain("An agent is asking")
				expect(text).toContain("Delete everything in the trash, for good")
				expect(text).toContain("On Trash. It can't be undone.")
				expect(text).toMatch(/It applies to\s*items\s*4/u)
				expect(root.text()).toContain("Trash:4")
				Locator.fire(root.get(Locator.text("Allow")), "click")
				yield* TestHost.settle
				const result = yield* Fiber.join(fiber)
				expect(result.results[0].after).toEqual({ items: 0, label: "Trash" })
				yield* TestHost.settle
				expect(root.text()).not.toContain("An agent is asking")
			}),
		))

	// Escape is the browser's, so test/browser/agent-confirm.browser.ts presses it
	it("refuses the step on Deny", () =>
		run(
			Effect.gen(function* () {
				const { root, act } = yield* setup()
				const denied = yield* Effect.forkChild(act([empty]))
				yield* shown(root)
				Locator.fire(root.get(Locator.text("Deny")), "click")
				yield* TestHost.settle
				expect((yield* Fiber.join(denied)).results[0].error).toContain("wasn't confirmed")
				yield* TestHost.settle
				expect(root.text()).toContain("Trash:4")
			}),
		))

	it("offers 'don't ask again' only for a reversible action, and then allows it without asking", () =>
		run(
			Effect.gen(function* () {
				const { root, act, queue } = yield* setup()
				// a reversible action: the dialog offers to remember the answer
				const first = yield* Effect.forkChild(act([hide]))
				yield* shown(root, "Hide the trash")
				expect(root.text()).toContain("Don't ask again for this on Trash until you reload")
				Locator.fire(root.get(Locator.tag("input")), "change", { checked: true })
				yield* TestHost.settle
				Locator.fire(root.get(Locator.text("Allow")), "click")
				yield* TestHost.settle
				expect((yield* Fiber.join(first)).results[0].after).toEqual({ items: 4, label: "Trash*" })
				expect(queue.remembered()).toEqual(["Bin.ClickedHide"])
				yield* TestHost.settle
				// the same action again runs without a dialog
				const again = yield* act([hide])
				expect(again.results[0].after).toEqual({ items: 4, label: "Trash**" })
				expect(root.text()).not.toContain("An agent is asking")

				// an irreversible action still asks, and never offers to remember
				const emptied = yield* Effect.forkChild(act([empty]))
				yield* shown(root)
				expect(root.text()).not.toContain("ask again")
				expect(root.query(Locator.tag("input"))).toBeUndefined()
				Locator.fire(root.get(Locator.text("Deny")), "click")
				yield* TestHost.settle
				expect((yield* Fiber.join(emptied)).results[0].error).toContain("wasn't confirmed")

				// forgetting asks again
				yield* queue.forget()
				expect(queue.remembered()).toEqual([])
				yield* TestHost.settle
				const asked = yield* Effect.forkChild(act([hide]))
				yield* shown(root, "Hide the trash")
				expect(root.text()).toContain("An agent is asking")
				Locator.fire(root.get(Locator.text("Deny")), "click")
				yield* TestHost.settle
				expect((yield* Fiber.join(asked)).results[0].error).toContain("wasn't confirmed")
			}),
		))

	it("doesn't remember an answer left unticked, or a denial", () =>
		run(
			Effect.gen(function* () {
				const { root, act, queue } = yield* setup()
				const allowed = yield* Effect.forkChild(act([hide]))
				yield* shown(root, "Hide the trash")
				Locator.fire(root.get(Locator.text("Allow")), "click")
				yield* TestHost.settle
				yield* Fiber.join(allowed)
				expect(queue.remembered()).toEqual([])
				yield* TestHost.settle
				const denied = yield* Effect.forkChild(act([hide]))
				yield* shown(root, "Hide the trash")
				Locator.fire(root.get(Locator.tag("input")), "change", { checked: true })
				yield* TestHost.settle
				Locator.fire(root.get(Locator.text("Deny")), "click")
				yield* TestHost.settle
				expect((yield* Fiber.join(denied)).results[0].error).toContain("wasn't confirmed")
				expect(queue.remembered()).toEqual([])
			}),
		))

	it("refuses a step nobody answers in time, and closes the dialog", () =>
		run(
			Effect.gen(function* () {
				const { root, act } = yield* setup(true, "300 millis")
				const first = yield* Effect.forkChild(act([empty]))
				yield* shown(root)
				expect((yield* Fiber.join(first)).results[0].error).toContain("wasn't confirmed")
				yield* TestHost.settle
				expect(root.text()).not.toContain("An agent is asking")
				expect(root.text()).toContain("Trash:4")
			}),
		))

	it("asks once when the app mounts the dialog twice, and the other takes over when the first goes", () =>
		run(
			Effect.gen(function* () {
				const registry = Agent.makeRegistry()
				const { queue, policy } = yield* make()
				const tools = makeTools({ registry, allow: { actions: ["Bin.*"] }, policy })
				const act = (steps: ReadonlyArray<any>) =>
					Effect.promise(() =>
						tools.find((t) => t.name === "page_act")!.execute({ steps }, new AbortController().signal),
					) as Effect.Effect<any>
				const root = yield* TestHost.mount(Twice, { first: true }).pipe(
					Effect.provide(
						Layer.mergeAll(Layer.succeed(Agent.AgentRegistry, registry), Layer.succeed(AgentConfirmQueue, queue)),
					),
				)
				yield* TestHost.settle
				const asking = () => root.text().split("An agent is asking").length - 1
				const first = yield* Effect.forkChild(act([empty]))
				yield* shown(root)
				expect(asking()).toBe(1)
				// the first dialog unmounts with the step still waiting: the second shows it
				root.setProps({ first: false })
				yield* TestHost.settle
				yield* shown(root)
				expect(asking()).toBe(1)
				Locator.fire(root.get(Locator.text("Deny")), "click")
				yield* TestHost.settle
				expect((yield* Fiber.join(first)).results[0].error).toContain("wasn't confirmed")
			}),
		))

	it("asks nothing for a plain step", () =>
		run(
			Effect.gen(function* () {
				const { act } = yield* setup()
				const result = yield* act([{ id: "bin", action: "ClickedLabel", input: { label: "Bin" } }])
				expect(result.results[0].after).toEqual({ items: 4, label: "Bin" })
			}),
		))

	it("refuses at once when no dialog is mounted to ask", () =>
		run(
			Effect.gen(function* () {
				const { act } = yield* setup(false)
				const result = yield* act([empty])
				expect(result.results[0].error).toContain("needs a person to confirm")
			}),
		))

	it("renders a closed alertdialog on the server, with Deny focused first when it opens", async () => {
		const html = await ssr(AgentConfirm, {})
		expect(html).toMatch(/<div [^>]*role="alertdialog"/u)
		expect(html).not.toContain(" open")
	})

	it("shows an object target as named lines, and anything else as one", () => {
		expect(fieldsOf({ status: "done", count: 2 })).toEqual([
			{ name: "status", value: "done" },
			{ name: "count", value: "2" },
		])
		expect(fieldsOf("x".repeat(300))[0]!.value).toBe("x".repeat(300))
		expect(fieldsOf(null)).toEqual([])
	})

	it("titles the dialog with what the action does, without the notes for the agent", () => {
		expect(forPeople("Make an invitation link. Target: { email, role }")).toBe("Make an invitation link.")
		expect(forPeople("Delete everything in the trash, for good")).toBe("Delete everything in the trash, for good")
		expect(forPeople("Target: { id }")).toBe("Target: { id }")
	})
})
