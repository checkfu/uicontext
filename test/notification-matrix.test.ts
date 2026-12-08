import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { NotificationMatrix, NotificationMatrixEvents, type NotificationMatrixProps } from "../src/NotificationMatrix.ts"
import { cadenceOf, cellOn } from "../src/NotificationMatrix.core.ts"

// Notification Matrix: the rules both hosts share. A box ticks, a channel's box ticks every free
// event, locked boxes and channels not set up don't move, and a cadence must be one the channel has.

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const props: NotificationMatrixProps = {
	label: "Notifications",
	channels: [{ id: "inbox", name: "Inbox" }, { id: "email", name: "Email", cadences: ["Right away", "Daily digest"] }, { id: "chat", name: "Chat", unavailable: "Connect a chat app" }],
	groups: [
		{ name: "Pages", events: [{ id: "mention", label: "Mentions" }, { id: "edit", label: "Edits" }] },
		{ name: "Account", events: [{ id: "sign-in", label: "New sign-in", locked: { email: "Security mail always sends" } }] },
	],
	value: { mention: ["inbox"] },
}

describe("NotificationMatrix", () => {
	it("starts with locked boxes on, and ticks a box", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(NotificationMatrix, props)
			expect(s.current.model.value["sign-in"]).toEqual(["email"])
			s.send({ _tag: "ToggledCell", event: "edit", channel: "email" })
			expect(s.current.emitted).toEqual([NotificationMatrixEvents.RequestedChange({ value: { mention: ["inbox"], "sign-in": ["email"], edit: ["email"] }, cadence: {} })])
			s.emitted(s.current.emitted[0]!)
		})))

	it("leaves locked boxes and channels not set up alone", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(NotificationMatrix, props)
			s.send({ _tag: "ToggledCell", event: "sign-in", channel: "email" }).send({ _tag: "ToggledCell", event: "mention", channel: "chat" }).send({ _tag: "ToggledChannel", channel: "chat" })
			expect(s.current.emitted).toEqual([])
		})))

	it("turns a channel on for every free event, then off", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(NotificationMatrix, props)
			s.send({ _tag: "ToggledChannel", channel: "email" })
			expect(s.current.model.value).toEqual({ mention: ["inbox", "email"], edit: ["email"], "sign-in": ["email"] })
			s.emitted(s.current.emitted[0]!)
			s.send({ _tag: "ToggledChannel", channel: "email" })
			expect(s.current.model.value).toEqual({ mention: ["inbox"], edit: [], "sign-in": ["email"] })
			s.emitted(s.current.emitted[0]!)
		})))

	it("picks only a cadence the channel has, and reads the first by default", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(NotificationMatrix, props)
			const email = props.channels[1]!
			expect(cadenceOf(s.current.model.cadence, email)).toBe("Right away")
			s.send({ _tag: "PickedCadence", channel: "email", cadence: "Hourly" })
			expect(s.current.emitted).toEqual([])
			s.send({ _tag: "PickedCadence", channel: "email", cadence: "Daily digest" })
			expect(cadenceOf(s.current.model.cadence, email)).toBe("Daily digest")
			s.emitted(s.current.emitted[0]!)
		})))

	it("moves the tab stop with the arrows, past channels not set up", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(NotificationMatrix, props)
			expect(s.current.model.at).toBe("mention|inbox")
			s.send({ _tag: "PressedKey", key: "ArrowRight", event: "mention", channel: "inbox" }).resolve(HtmlCommand.Focus, { found: true })
			expect(s.current.model.at).toBe("mention|email")
			s.send({ _tag: "PressedKey", key: "ArrowRight", event: "mention", channel: "email" }).resolve(HtmlCommand.Focus, { found: true })
			s.send({ _tag: "PressedKey", key: "ArrowDown", event: "mention", channel: "email" }).resolve(HtmlCommand.Focus, { found: true })
			expect(s.current.model.at).toBe("edit|email")
		})))

	it("shows a locked box on and a channel not set up off", () => {
		const [inbox, email, chat] = props.channels
		const signIn = props.groups[1]!.events[0]!
		expect(cellOn({}, signIn, email!)).toBe(true)
		expect(cellOn({ "sign-in": ["chat"] }, signIn, chat!)).toBe(false)
		expect(cellOn({}, signIn, inbox!)).toBe(false)
	})
})
