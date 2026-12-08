import { Component } from "effect/ui"
import { Effect, Layer, Redacted } from "effect"
import { Auth, AuthRefused, EmailSignIn, emailSignInLayer } from "../../../../src/EmailSignIn.ts"

// your backend, behind the Auth service
const MyAuth = Layer.succeed(Auth, {
	send: (email) => Effect.as(Effect.tryPromise({ try: () => fetch("/api/auth/send", { method: "POST", body: JSON.stringify({ email }) }), catch: () => new AuthRefused({ reason: "Couldn't send. Try again." }) }), "code" as const),
	verify: (email, code) =>
		Effect.tryPromise({
			try: () => fetch("/api/auth/verify", { method: "POST", body: JSON.stringify({ email, code: Redacted.value(code) }) }).then((r) => r.json() as Promise<{ id: string; email: string }>),
			catch: () => new AuthRefused({ reason: "That code isn't right." }),
		}),
})

export const SignIn = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(MyAuth))))
