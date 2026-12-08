import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Layer, Redacted, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Auth, AuthRefused, EmailSignIn, emailSignInLayer } from "../src/EmailSignIn.ts"
import { emailProblem } from "../src/domain/Auth.ts"
import { run } from "./kit-harness.ts"

// Email sign-in: an email, then a code checked by the app's Auth, or a link; a wrong code says so.

const asked: Array<string> = []
const TestAuth = Layer.succeed(Auth, {
	send: (email, invitation) => Effect.sync(() => (asked.push(`send:${email}:${invitation ?? ""}`), email.endsWith(".link") ? "link" as const : "code" as const)),
	verify: (email, code, invitation) =>
		Redacted.value(code) === "123456"
			? Effect.succeed({ id: "u1", email, ...(invitation === undefined ? {} : { name: invitation }) })
			: Effect.fail(new AuthRefused({ reason: "That code isn't right." })),
})
const SignIn = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(TestAuth))))

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })
const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ invite: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		h.div.children(
			SignIn(h, {
				key: "sign-in",
				props: { app: "Northstar", ...(h.props.invite === true ? { invitation: { workspace: "Northstar", inviter: "Ana Lima", email: "bo@x.dev", token: "inv-1" } } : {}) },
				onEmit: { SignedIn: ({ signedIn }) => HostMessage.Heard({ event: `in:${signedIn.email}` }) },
			}),
			h.output.children(model.heard.join(" ")),
		),
})

describe("email sign-in", () => {
	it("judges an email", () => {
		expect(emailProblem("")).toBe("Enter your email.")
		expect(emailProblem("ana@")).toBe("Enter an email like name@company.com.")
		expect(emailProblem(" ana@x.dev ")).toBeUndefined()
	})

	it("sends a code, refuses a wrong one, and signs in with the right one", () =>
		run(Effect.gen(function* () {
			const root = yield* TestHost.mount(Host, {})
			yield* TestHost.settle
			expect(root.text()).toContain("Sign in to Northstar")
			Locator.fire(root.get(Locator.tag("form")), "submit", {})
			yield* TestHost.settle
			expect(root.text()).toContain("Enter your email.")
			Locator.fire(root.get(Locator.attr("type", "email")), "input", { value: "ana@x.dev" })
			Locator.fire(root.get(Locator.tag("form")), "submit", {})
			yield* TestHost.settle
			expect(root.text()).toContain("We sent a code to ana@x.dev.")
			const typed = root.get(Locator.attr("name", "code"))
			Locator.fire(typed, "input", { value: "000000" })
			yield* TestHost.settle
			Locator.fire(root.get(Locator.tag("form")), "submit", {})
			yield* TestHost.settle
			expect(root.text()).toContain("That code isn't right.")
			Locator.fire(root.get(Locator.attr("name", "code")), "input", { value: "123456" })
			yield* TestHost.settle
			Locator.fire(root.get(Locator.tag("form")), "submit", {})
			yield* TestHost.settle
			expect(Locator.textOf(root.get(Locator.tag("output")))).toBe("in:ana@x.dev")
		})))

	it("joins by invitation with its address, and sends the invitation along", () =>
		run(Effect.gen(function* () {
			asked.length = 0
			const root = yield* TestHost.mount(Host, { invite: true })
			yield* TestHost.settle
			expect(root.text()).toContain("Join Northstar")
			expect(root.text()).toContain("Ana Lima invited you.")
			Locator.fire(root.get(Locator.tag("form")), "submit", {})
			yield* TestHost.settle
			expect(asked).toEqual(["send:bo@x.dev:inv-1"])
		})))
})
