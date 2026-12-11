import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator, Story } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { WaitForCopyActionsFeedback, WriteCopyAction } from "../src/CopyActions.core.ts"
import { CopyActions, CopyActionsEvents, CopyActionsMessage, type CopyActionsProps } from "../src/CopyActions.ts"

// Copy Actions: a press copies its value, the latest press wins, and a copy that took says so.

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const props: CopyActionsProps = {
	label: "Copy",
	items: [
		{ id: "link", label: "Copy link", value: "https://help.lumen.example/tickets/T-4821", keys: { key: ",", mod: true, shift: true } },
		{ id: "number", label: "Copy ticket number", value: "T-4821", keys: { key: ".", mod: true } },
	],
}

describe("CopyActions", () => {
	it("copies the pressed action's value and emits Copied", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(CopyActions, props)
				s.send(CopyActionsMessage.PressedCopy({ id: "number" }))
				expect(s.pending.map((p) => p.command.args)).toEqual([{ id: "number", value: "T-4821", attempt: 1 }])
				s.resolve(WriteCopyAction, CopyActionsMessage.CompletedCopy({ attempt: 1, id: "number", value: "T-4821", copied: true }))
				expect(s.model.copied).toBe("number")
				s.emitted(CopyActionsEvents.Copied({ id: "number", value: "T-4821" }))
				s.resolve(WaitForCopyActionsFeedback, CopyActionsMessage.CompletedFeedbackDelay({ attempt: 1 }))
				expect(s.model.copied).toBe(null)
			}),
		))

	it("counts only the latest press", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(CopyActions, props)
				s.send(CopyActionsMessage.PressedCopy({ id: "link" })).send(CopyActionsMessage.PressedCopy({ id: "number" }))
				// the first copy lands late: nothing shows and nothing is emitted
				s.send(CopyActionsMessage.CompletedCopy({ attempt: 1, id: "link", value: props.items[0]!.value, copied: true }))
				expect(s.model.copied).toBe(null)
				expect(s.current.emitted).toEqual([])
				s.resolve(WriteCopyAction, CopyActionsMessage.CompletedCopy({ attempt: 2, id: "number", value: "T-4821", copied: true }))
				expect(s.model.copied).toBe("number")
				s.emitted(CopyActionsEvents.Copied({ id: "number", value: "T-4821" }))
				// an older moment ending leaves the newer check alone
				s.send(CopyActionsMessage.CompletedFeedbackDelay({ attempt: 1 }))
				expect(s.model.copied).toBe("number")
				s.resolve(WaitForCopyActionsFeedback, CopyActionsMessage.CompletedFeedbackDelay({ attempt: 2 }))
				expect(s.model.copied).toBe(null)
			}),
		))

	it("says it couldn't copy, asks the app to toast it, and ignores an action it doesn't have", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(CopyActions, props)
				s.send(CopyActionsMessage.PressedCopy({ id: "link" }))
				s.resolve(WriteCopyAction, CopyActionsMessage.CompletedCopy({ attempt: 1, id: "link", value: props.items[0]!.value, copied: false }))
					.emitted(CopyActionsEvents.CopyFailed({ id: "link", value: props.items[0]!.value }))
				expect(s.model).toEqual({ attempt: 1, copied: null, failed: "link" })
				s.send(CopyActionsMessage.PressedCopy({ id: "nope" }))
				expect(s.model.attempt).toBe(1)
				s.send(CopyActionsMessage.PressedCopy({ id: "number" }))
				expect(s.model.failed).toBe(null)
				s.resolve(WriteCopyAction, CopyActionsMessage.CompletedCopy({ attempt: 2, id: "number", value: "T-4821", copied: true }))
					.emitted(CopyActionsEvents.Copied({ id: "number", value: "T-4821" }))
					.resolve(WaitForCopyActionsFeedback, CopyActionsMessage.CompletedFeedbackDelay({ attempt: 2 }))
			}),
		))

	it("names each button, shows its shortcut, and answers it from the page", () => {
		const s = HtmlScene.start(CopyActions, props)
		const link = s.get(HtmlLocator.role("button", { name: "Copy link" }))
		expect(link.attrs?.["title"]).toBe("Copy link (⌘⇧,)")
		expect(link.attrs?.["aria-keyshortcuts"]).toBe("Meta+Shift+, Control+Shift+,")
		s.expect(HtmlLocator.role("group", { name: "Copy" })).toExist()
		// Shift turns the comma into "<" on most keyboards
		s.fireDocument("keydown", { key: "<", meta: true, shift: true })
		expect(s.pending.map((p) => p.command.args)).toEqual([{ id: "link", value: props.items[0]!.value, attempt: 1 }])
		s.resolve(WriteCopyAction, CopyActionsMessage.CompletedCopy({ attempt: 1, id: "link", value: props.items[0]!.value, copied: true }))
			.emitted(CopyActionsEvents.Copied({ id: "link", value: props.items[0]!.value }))
		s.expect(Locator.text("Copied")).toExist()
		s.fireDocument("keydown", { key: ".", ctrl: true })
		s.resolve(WriteCopyAction, CopyActionsMessage.CompletedCopy({ attempt: 2, id: "number", value: "T-4821", copied: true }))
			.emitted(CopyActionsEvents.Copied({ id: "number", value: "T-4821" }))
			.resolve(WaitForCopyActionsFeedback, CopyActionsMessage.CompletedFeedbackDelay({ attempt: 2 }))
	})
})
