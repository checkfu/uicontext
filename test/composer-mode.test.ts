import { Effect, Schema, type Scope } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Story, TestHost } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { ComposerEvents, ComposerLogic, ComposerMessage, ComposerProps, modeOf } from "../src/Composer.core.ts"
import { Composer } from "../src/Composer.ts"

// Modes may come after the composer does (fetched with the workspace): the first offered is in force
// until one is picked, and a picked one stays in force only while it is offered. What is sent and
// what the select shows agree with that.

const composer: ComposerProps = { label: "Message Scout" }
const agent = { id: "agent", label: "Agent" }
const ask = { id: "ask", label: "Ask" }
const plan = { id: "plan", label: "Plan" }

const words = "Ship it"
const wrote = () => ComposerMessage.UpdatedDraft({ text: words, caret: words.length })
const drafted = () => ComposerEvents.RequestedDraft({ text: words })
const sentWith = (mode: string | null) => ComposerEvents.RequestedSend({ text: words, mode, queued: false })
const emptied = () => ComposerEvents.RequestedDraft({ text: "" })

// the composer places a slot, so a parent places it, as an app does
const Host = Html.component({ name: "Host", props: ComposerProps, model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: {},
	view: (h) => Composer(h, { props: h.props, onEmit: () => undefined }),
})

/** A Story or a Play on the test host, for the life of the test. */
const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

describe("the composer's mode", () => {
	it("sends in the first mode offered, when the modes arrive after it did", () =>
		run(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, composer)
			// nothing offered: there is no mode to send in
			expect(modeOf(s.model, composer)).toBeNull()
			s.props({ ...composer, modes: [agent, ask] })
			expect(modeOf(s.model, { modes: [agent, ask] })).toBe("agent")
			s.send(wrote()).emitted(drafted())
			s.send(ComposerMessage.SubmittedDraft()).emitted(sentWith("agent"), emptied())
		})))

	it("sends in the mode picked while it is still offered, else in the first offered", () => {
		const modeInForce = (mode: string | null) => modeOf({ mode }, { modes: [agent, ask] })
		expect(modeInForce("ask")).toBe("ask")
		// a mode no longer offered is not in force: the first offered is
		expect(modeInForce("plan")).toBe("agent")
		expect(modeInForce(null)).toBe("agent")
		const s = Story.start(ComposerLogic, { ...composer, modes: [agent, ask] })
		s.send(ComposerMessage.ChangedMode({ mode: "ask" })).send(wrote()).emitted(drafted())
		s.send(ComposerMessage.SubmittedDraft()).emitted(sentWith("ask"), emptied())
	})

	it("shows the mode in force in its select, from the moment the modes arrive", () =>
		run(Effect.gen(function* () {
			const page = yield* HtmlPlay.make(Host, composer)
			const select = HtmlLocator.role("combobox", { name: "Mode" })
			yield* page.expect(select).toBeAbsent()
			page.root.setProps({ ...composer, modes: [agent, ask] })
			yield* page.expect(select).toHaveValue("agent")
			yield* page.change(select, { value: "ask" })
			yield* page.expect(select).toHaveValue("ask")
			// Ask is no longer offered: the select says which mode is in force now
			page.root.setProps({ ...composer, modes: [agent, plan] })
			yield* page.expect(select).toHaveValue("agent")
		})))
})
