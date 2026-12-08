import { Command, Component, UiSchema } from "effect/ui"
import { Effect, Layer, Redacted, Schema } from "effect"
import { Auth, AuthRefused, emailProblem, Invitation, SignedIn, SignInMethod } from "./domain/Auth.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Signing in by email, on any host: an email, then a code to type or a link to open, through the
// app's `Auth` service (./domain/Auth.ts). With an invitation it's joining a workspace; after a
// sign-out it says so. The screen asks `Auth` itself, so give it the app's service:
//
//   EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(MyAuth))))
//
// and demos and tests `sampleAuth()`. The browser draws it in ./EmailSignIn.ts, a phone in
// ./native/EmailSignIn.ts.

export { Auth, AuthRefused, Invitation, sampleAuth, SignedIn, SignInMethod } from "./domain/Auth.ts"

export const EmailSignInProps = /* @__PURE__ */ Schema.Struct({
	/** the app's name: "Sign in to Northstar" */
	app: Schema.String,
	/** the invitation this person is answering, as the app looked it up */
	invitation: Schema.optional(Invitation),
	/** they just signed out: say so above the form */
	signedOut: Schema.optional(Schema.Boolean),
	/** the email to start with, such as the last one used here */
	email: Schema.optional(Schema.String),
})
export type EmailSignInProps = typeof EmailSignInProps.Type

export const EmailSignInModel = /* @__PURE__ */ Schema.Struct({
	step: Schema.Literals(["email", "code", "link"]),
	email: Schema.String,
	code: Schema.Redacted(Schema.String),
	/** a submit was tried, so the email field says what's wrong */
	tried: Schema.Boolean,
	/** what the app refused, in its words */
	refusal: Schema.NullOr(Schema.String),
	/** a send or a check is on its way */
	busy: Schema.Boolean,
	/** the code or link went out again */
	resent: Schema.Boolean,
})
export type EmailSignInModel = typeof EmailSignInModel.Type

export const EmailSignInMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedEmail: { email: Schema.String },
	SubmittedEmail: {},
	SentSignIn: { method: SignInMethod, again: Schema.Boolean },
	UpdatedCode: { code: Schema.Redacted(Schema.String) },
	SubmittedCode: {},
	VerifiedCode: { signedIn: SignedIn },
	FailedAuth: { reason: Schema.String },
	ClickedSendAgain: {},
	ClickedChangeEmail: {},
})
export type EmailSignInMessage = typeof EmailSignInMessage.Type

export const EmailSignInEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the code checked out: the app starts the session and moves on */
	SignedIn: { signedIn: SignedIn },
})

/** Sends a code or a link through `Auth`. */
export class SendSignIn extends Command.Service<SendSignIn>()("uicontext/SendSignIn", {
	args: { email: Schema.String, invitation: Schema.optional(Schema.String), again: Schema.Boolean },
	success: EmailSignInMessage,
	mode: "switch",
}) {}

/** Checks a code through `Auth`. */
export class VerifySignIn extends Command.Service<VerifySignIn>()("uicontext/VerifySignIn", {
	args: { email: Schema.String, code: Schema.Redacted(Schema.String), invitation: Schema.optional(Schema.String) },
	success: EmailSignInMessage,
	mode: "switch",
}) {}

const refused = (error: AuthRefused) => EmailSignInMessage.FailedAuth({ reason: error.reason })

/** The sign-in screen's commands over the app's `Auth`. */
export const emailSignInLayer: Layer.Layer<SendSignIn | VerifySignIn, never, Auth> = /* @__PURE__ */ Layer.mergeAll(
	SendSignIn.toLayer(Effect.gen(function* () {
		const auth = yield* Auth
		return ({ email, invitation, again }) =>
			auth.send(email, invitation).pipe(Effect.match({ onSuccess: (method) => EmailSignInMessage.SentSignIn({ method, again }), onFailure: refused }))
	})),
	VerifySignIn.toLayer(Effect.gen(function* () {
		const auth = yield* Auth
		return ({ email, code, invitation }) =>
			auth.verify(email, code, invitation).pipe(Effect.match({ onSuccess: (signedIn) => EmailSignInMessage.VerifiedCode({ signedIn }), onFailure: refused }))
	})),
)

/** Codes are six digits. */
export const CODE_LENGTH = 6

const EmailSignInDefinition = /* @__PURE__ */ Component.define({
	name: "EmailSignIn",
	props: EmailSignInProps,
	model: EmailSignInModel,
	message: EmailSignInMessage,
	events: EmailSignInEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, busy: false }),
})

/** The email sign-in with no view: `Html.component(EmailSignInLogic)` and `Native.component(EmailSignInLogic)` draw it. */
export const EmailSignInLogic = /* @__PURE__ */ EmailSignInDefinition.logic({
	init: ({ props }) => ({ step: "email", email: props.email ?? props.invitation?.email ?? "", code: Redacted.make(""), tried: false, refusal: null, busy: false, resent: false }),
	update: {
		UpdatedEmail: ($, { email }) => $.evolve({ email, refusal: null }),
		SubmittedEmail: ($) =>
			$.model.busy
				? $.model
				: emailProblem($.model.email) !== undefined
					? $.evolve({ tried: true })
					: $.evolve({ tried: true, busy: true, refusal: null, resent: false }).run(
							SendSignIn.make({ email: $.model.email.trim(), again: false, ...($.props.invitation === undefined ? {} : { invitation: $.props.invitation.token }) }),
						),
		SentSignIn: ($, { method, again }) => $.evolve({ step: method, busy: false, resent: again, code: Redacted.make("") }),
		UpdatedCode: ($, { code }) => $.evolve({ code, refusal: null }),
		SubmittedCode: ($) =>
			$.model.busy || Redacted.value($.model.code).length < CODE_LENGTH
				? $.model
				: $.evolve({ busy: true, refusal: null }).run(
						VerifySignIn.make({ email: $.model.email.trim(), code: $.model.code, ...($.props.invitation === undefined ? {} : { invitation: $.props.invitation.token }) }),
					),
		VerifiedCode: ($, { signedIn }) => $.evolve({ busy: false }).emit(EmailSignInEvents.SignedIn({ signedIn })),
		FailedAuth: ($, { reason }) => $.evolve({ busy: false, refusal: reason }),
		ClickedSendAgain: ($) =>
			$.model.busy
				? $.model
				: $.evolve({ busy: true, refusal: null, resent: false }).run(
						SendSignIn.make({ email: $.model.email.trim(), again: true, ...($.props.invitation === undefined ? {} : { invitation: $.props.invitation.token }) }),
					),
		ClickedChangeEmail: ($) => $.evolve({ step: "email", code: Redacted.make(""), refusal: null, resent: false, busy: false }),
	},
})

/** What the email field should say, once a submit was tried. */
export const emailFieldProblem = (model: EmailSignInModel) => (model.tried ? emailProblem(model.email) : undefined)
