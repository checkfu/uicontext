import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Redacted, Schema } from "effect"
import { AuthFrame, AuthHeader } from "../../../../src/blocks/saas/AuthFrame.ts"
import { SignIn } from "../../../../src/blocks/saas/SignIn.ts"
import { Button } from "../../../../src/Button.ts"
import { accepted, Outcome, pending, refused } from "../../../../src/domain/Outcome.ts"
import { brand, legal, providers, Settle, testimonial } from "./sample.ts"
import { checkIcon } from "../../../../src/blocks/saas/Icons.ts"

// Any password of 8 or more characters signs in; a shorter one is refused, as a server would.

const Message = UiSchema.TaggedEnum({
	RequestedSignIn: { email: Schema.String, password: Schema.Redacted(Schema.String) },
	RequestedLink: { request: Schema.String },
	RequestedProvider: { provider: Schema.String },
	CompletedSettle: { request: Schema.String },
	ClickedSignOut: {},
})

const make = (name: string, split: boolean) =>
	Html.component({
		name,
		model: Schema.Struct({ outcome: Schema.NullOr(Outcome), good: Schema.Boolean, signedIn: Schema.NullOr(Schema.String) }),
		message: Message,
	}).make({
		init: () => ({ outcome: null, good: false, signedIn: null }),
		update: {
			RequestedSignIn: ($, { email, password }) =>
				$.evolve({ outcome: pending("sign-in"), good: Redacted.value(password).length >= 8, signedIn: email })
					.run(Settle.make({ request: "sign-in", ms: 900 }).pipe(Command.map((request) => Message.CompletedSettle({ request })))),
			RequestedLink: ($, { request }) =>
				$.evolve({ outcome: pending(request) })
					.run(Settle.make({ request, ms: 800 }).pipe(Command.map((request) => Message.CompletedSettle({ request })))),
			RequestedProvider: ($, { provider }) =>
				$.evolve({ outcome: pending(`provider:${provider}`) })
					.run(Settle.make({ request: `provider:${provider}`, ms: 900 }).pipe(Command.map((request) => Message.CompletedSettle({ request })))),
			CompletedSettle: ($, { request }) =>
				request === "sign-in"
					? $.model.good
						? $.evolve({ outcome: accepted(request) })
						: $.evolve({ outcome: refused(request, "That email and password don’t match. Try again, or reset your password."), signedIn: null })
					: request.startsWith("provider:")
						? $.evolve({ outcome: refused(request, "This preview has no identity provider. In your app, this opens its sign-in page.") })
						: $.evolve({ outcome: accepted(request) }),
			ClickedSignOut: ($) => $.evolve({ outcome: null, signedIn: null }),
		},
		view: (h, model) =>
			model.outcome?._tag === "Accepted" && model.outcome.request === "sign-in"
				? AuthFrame(h, {
						brand,
						children: [
							AuthHeader(h, { icon: checkIcon, title: "You’re signed in", lede: `Signed in as ${model.signedIn ?? ""}. Your app takes over from here.` }),
							Button(h, { emphasis: "outline", size: "lg" }).on("click", Message.ClickedSignOut()).children("Back to sign in"),
						],
					})
				: SignIn(h, {
						props: {
							brand,
							legal,
							providers,
							magicLink: true,
							links: { forgotPassword: "#forgot", signUp: "#sign-up" },
							outcome: model.outcome,
							...(split ? { testimonial } : {}),
						},
						onEmit: {
							RequestedSignIn: ({ email, password }) => Message.RequestedSignIn({ email, password }),
							RequestedLink: ({ request }) => Message.RequestedLink({ request }),
							RequestedProvider: ({ provider }) => Message.RequestedProvider({ provider }),
						},
					}),
	})

export const SignInPreview = make("SignInPreview", false)
export const SignInSplitPreview = make("SignInSplitPreview", true)
