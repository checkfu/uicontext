import { Context, Effect, Layer, Redacted, Schema } from "effect"

// Signing in by email, with no host: the app's `Auth` service sends a code or a link and checks the
// code; the sign-in screens (../EmailSignIn.core.ts) ask it. An invitation names the workspace a
// person is joining and who asked them. `sampleAuth` stands in for a backend in demos and tests.

/** How a sign-in reaches the person: a code to type here, or a link to open. */
export const SignInMethod = /* @__PURE__ */ Schema.Literals(["code", "link"])
export type SignInMethod = typeof SignInMethod.Type

/** An invitation the app looked up from its link. */
export const Invitation = /* @__PURE__ */ Schema.Struct({
	/** the workspace being joined: "Northstar" */
	workspace: Schema.String,
	/** who sent it: "Ana Lima" */
	inviter: Schema.optional(Schema.String),
	/** the address it was sent to; the email field starts with it */
	email: Schema.optional(Schema.String),
	/** the role it gives, as words: "Member" */
	role: Schema.optional(Schema.String),
	/** the code in the link, sent back with the sign-in so it's accepted */
	token: Schema.String,
})
export type Invitation = typeof Invitation.Type

/** Who signed in. */
export const SignedIn = /* @__PURE__ */ Schema.Struct({ id: Schema.String, email: Schema.String, name: Schema.optional(Schema.String) })
export type SignedIn = typeof SignedIn.Type

/** The app said no, in words for the person: "That code has expired. Send a new one." */
export class AuthRefused extends Schema.TaggedError<AuthRefused>()("AuthRefused", { reason: Schema.String }) {}

/** What an app implements to sign people in by email. */
export class Auth extends Context.Service<Auth, {
	/** send a code or a link to `email`; say which, the same whether or not it has an account */
	readonly send: (email: string, invitation?: string) => Effect.Effect<SignInMethod, AuthRefused>
	/** check the code `send` sent; with an invitation, accepting it too */
	readonly verify: (email: string, code: Redacted.Redacted<string>, invitation?: string) => Effect.Effect<SignedIn, AuthRefused>
}>()("uicontext/Auth") {}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

/** Why this won't do as an email, or undefined when it will. */
export const emailProblem = (value: string): string | undefined =>
	value.trim() === "" ? "Enter your email." : EMAIL.test(value.trim()) ? undefined : "Enter an email like name@company.com."

/**
 * An `Auth` that sends nothing: every code is `code` (123456 by default), and addresses ending in
 * `link` (a sample domain such as `ana@example.link`) get a link instead.
 */
export const sampleAuth = (code = "123456"): Layer.Layer<Auth> =>
	Layer.succeed(Auth, {
		send: (email) => Effect.as(Effect.sleep("400 millis"), email.trim().toLowerCase().endsWith(".link") ? "link" : "code"),
		verify: (email, typed) =>
			Effect.sleep("400 millis").pipe(
				Effect.andThen(() =>
					Redacted.value(typed) === code
						? Effect.succeed({ id: email.trim().toLowerCase(), email: email.trim().toLowerCase() })
						: Effect.fail(new AuthRefused({ reason: "That code isn't right. Check the email and try again." })),
				),
			),
	})
