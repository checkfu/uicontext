import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { AcceptInvite } from "../../../../src/blocks/saas/AcceptInvite.ts"
import { AuthFrame, AuthHeader } from "../../../../src/blocks/saas/AuthFrame.ts"
import { ForgotPassword, ResetPassword } from "../../../../src/blocks/saas/PasswordReset.ts"
import { SignUp } from "../../../../src/blocks/saas/SignUp.ts"
import { TwoFactorChallenge, TwoFactorSetup } from "../../../../src/blocks/saas/TwoFactor.ts"
import { VerifyEmail } from "../../../../src/blocks/saas/VerifyEmail.ts"
import { accepted, Outcome, pending, refused } from "../../../../src/domain/Outcome.ts"
import { brand, legal, previewState, providers, sampleQrCode as sampleQr, Settle, testimonial, worstCase } from "./sample.ts"
import { checkIcon, shieldIcon } from "../../../../src/blocks/saas/Icons.ts"

// The account screens' previews, each with a stand-in server: a short wait, then the answer a real
// one would give. Codes ending in 0 are refused, so the error states are one keystroke away.

const Settled = UiSchema.TaggedEnum({ CompletedSettle: { request: Schema.String } })
const settle = (request: string, ms = 900) =>
	Settle.make({ request, ms }).pipe(Command.map((request) => Settled.CompletedSettle({ request })))
const OutcomeModel = Schema.Struct({ outcome: Schema.NullOr(Outcome) })

// ---------------------------------------------------------------------------

const SignUpMessage = UiSchema.TaggedEnum({
	RequestedSignUp: { email: Schema.String },
	RequestedProvider: { provider: Schema.String },
	CompletedSettle: { request: Schema.String },
})

export const SignUpPreview = Html.component({
	name: "SignUpPreview",
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), email: Schema.String }),
	message: SignUpMessage,
}).make({
	init: () => ({ outcome: null, email: "" }),
	update: {
		RequestedSignUp: ($, { email }) => $.evolve({ outcome: pending("sign-up"), email }).run(settle("sign-up")),
		RequestedProvider: ($, { provider }) => $.evolve({ outcome: pending(`provider:${provider}`) }).run(settle(`provider:${provider}`)),
		CompletedSettle: ($, { request }) =>
			$.evolve({
				outcome: request === "sign-up"
					? $.model.email.toLowerCase().startsWith("taken@")
						? refused(request, "That email already has an account. Sign in instead, or reset its password.")
						: accepted(request)
					: refused(request, "This preview has no identity provider. In your app, this opens its sign-in page."),
			}),
	},
	view: (h, { outcome, email }) =>
		outcome?._tag === "Accepted" && outcome.request === "sign-up"
			? AuthFrame(h, { brand, children: [AuthHeader(h, { icon: checkIcon, title: "Account created", lede: `Next, your app asks ${email} to verify the address.` })] })
			: SignUp(h, {
					props: { brand, legal, providers, links: { signIn: "#sign-in" }, outcome, ...(previewState("") === "split" ? { testimonial } : {}) },
					onEmit: {
						RequestedSignUp: ({ email }) => SignUpMessage.RequestedSignUp({ email }),
						RequestedProvider: ({ provider }) => SignUpMessage.RequestedProvider({ provider }),
					},
				}),
})

// ---------------------------------------------------------------------------

const ForgotMessage = UiSchema.TaggedEnum({ RequestedResetLink: { request: Schema.String }, CompletedSettle: { request: Schema.String } })

export const ForgotPasswordPreview = Html.component({ name: "ForgotPasswordPreview", model: OutcomeModel, message: ForgotMessage }).make({
	init: () => ({ outcome: null }),
	update: {
		RequestedResetLink: ($, { request }) => $.evolve({ outcome: pending(request) }).run(settle(request, 800)),
		CompletedSettle: ($, { request }) => $.evolve({ outcome: accepted(request) }),
	},
	view: (h, { outcome }) =>
		ForgotPassword(h, {
			props: { brand, links: { signIn: "#sign-in" }, outcome },
			onEmit: { RequestedResetLink: ({ request }) => ForgotMessage.RequestedResetLink({ request }) },
		}),
})

// ---------------------------------------------------------------------------

const ResetMessage = UiSchema.TaggedEnum({ RequestedReset: {}, CompletedSettle: { request: Schema.String } })

export const ResetPasswordPreview = Html.component({ name: "ResetPasswordPreview", model: OutcomeModel, message: ResetMessage }).make({
	init: () => ({ outcome: null }),
	update: {
		RequestedReset: ($) => $.evolve({ outcome: pending("reset") }).run(settle("reset")),
		CompletedSettle: ($, { request }) => $.evolve({ outcome: accepted(request) }),
	},
	view: (h, { outcome }) =>
		ResetPassword(h, {
			props: {
				brand,
				email: worstCase ? "maximiliana.oyelaran-featherstonehaugh@consolidated-logistics-holdings.example" : "ada@larkspur.studio",
				link: previewState("valid") === "expired" ? "expired" : "valid",
				links: { signIn: "#sign-in", forgotPassword: "#forgot" },
				outcome,
			},
			onEmit: { RequestedReset: () => ResetMessage.RequestedReset() },
		}),
})

// ---------------------------------------------------------------------------

const recoveryCodes = ["7kq2-mx9p", "c4rt-8wzn", "h2vb-q6ds", "p9fl-3tyk", "w5ne-r7gc", "b8xj-2mhu", "t3qa-k9vr", "e6zd-5pwl", "n2gs-v8cy", "u7mf-4hbt"]

const SetupMessage = UiSchema.TaggedEnum({
	RequestedVerify: { code: Schema.String },
	RequestedFinish: {},
	CompletedSettle: { request: Schema.String },
})

export const TwoFactorSetupPreview = Html.component({
	name: "TwoFactorSetupPreview",
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), code: Schema.String, codes: Schema.Boolean }),
	message: SetupMessage,
}).make({
	init: () => ({ outcome: null, code: "", codes: false }),
	update: {
		RequestedVerify: ($, { code }) => $.evolve({ outcome: pending("verify"), code }).run(settle("verify")),
		RequestedFinish: ($) => $.evolve({ outcome: pending("finish") }).run(settle("finish")),
		CompletedSettle: ($, { request }) =>
			request === "verify" && $.model.code.endsWith("0")
				? $.evolve({ outcome: refused(request, "That code didn’t work. Codes change every 30 seconds, so enter the one showing now.") })
				: $.evolve({ outcome: accepted(request), codes: true }),
	},
	view: (h, { outcome, codes }) =>
		outcome?._tag === "Accepted" && outcome.request === "finish"
			? AuthFrame(h, { brand, children: [AuthHeader(h, { icon: shieldIcon, title: "Two-step verification is on", lede: "Next time you sign in, have your phone ready." })] })
			: TwoFactorSetup(h, {
					props: { brand, qrCode: sampleQr, secret: "JBSWY3DPEHPK3PXPKL4Q", links: { cancel: "#settings" }, outcome, ...(codes || previewState("") === "codes" ? { recoveryCodes } : {}) },
					onEmit: {
						RequestedVerify: ({ code }) => SetupMessage.RequestedVerify({ code }),
						RequestedFinish: () => SetupMessage.RequestedFinish(),
					},
				}),
})

// ---------------------------------------------------------------------------

const ChallengeMessage = UiSchema.TaggedEnum({
	RequestedVerify: { request: Schema.String, code: Schema.String },
	CompletedSettle: { request: Schema.String },
})

export const TwoFactorChallengePreview = Html.component({
	name: "TwoFactorChallengePreview",
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), code: Schema.String }),
	message: ChallengeMessage,
}).make({
	init: () => ({ outcome: null, code: "" }),
	update: {
		RequestedVerify: ($, { request, code }) => $.evolve({ outcome: pending(request), code }).run(settle(request)),
		CompletedSettle: ($, { request }) =>
			$.evolve({
				outcome: $.model.code.endsWith("0")
					? refused(request, $.model.code.includes("-") ? "That recovery code isn’t valid, or it was used already." : "That code didn’t work. Enter the one showing in your app now.")
					: accepted(request),
			}),
	},
	view: (h, { outcome }) =>
		outcome?._tag === "Accepted"
			? AuthFrame(h, { brand, children: [AuthHeader(h, { icon: checkIcon, title: "You’re signed in", lede: "Your app takes over from here." })] })
			: TwoFactorChallenge(h, {
					props: { brand, outcome, links: { signIn: "#sign-in", help: "#help" } },
					onEmit: { RequestedVerify: ({ request, code }) => ChallengeMessage.RequestedVerify({ request, code }) },
				}),
})

// ---------------------------------------------------------------------------

const VerifyMessage = UiSchema.TaggedEnum({
	RequestedVerify: { request: Schema.String, code: Schema.String },
	RequestedResend: { request: Schema.String },
	CompletedSettle: { request: Schema.String },
	RequestedChangeEmail: {},
})

export const VerifyEmailPreview = Html.component({
	name: "VerifyEmailPreview",
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), code: Schema.String }),
	message: VerifyMessage,
}).make({
	init: () => ({ outcome: null, code: "" }),
	update: {
		RequestedVerify: ($, { request, code }) => $.evolve({ outcome: pending(request), code }).run(settle(request)),
		RequestedResend: ($, { request }) => $.evolve({ outcome: pending(request) }).run(settle(request, 700)),
		CompletedSettle: ($, { request }) =>
			$.evolve({
				outcome: request.startsWith("verify") && $.model.code.endsWith("0")
					? refused(request, "That code isn’t right, or it expired. Check the newest email.")
					: accepted(request),
			}),
		RequestedChangeEmail: ($) => $.model,
	},
	view: (h, { outcome }) =>
		VerifyEmail(h, {
			props: { brand, email: worstCase ? "maximiliana.oyelaran-featherstonehaugh@consolidated-logistics-holdings.example" : "ada@larkspur.studio", outcome },
			onEmit: {
				RequestedVerify: ({ request, code }) => VerifyMessage.RequestedVerify({ request, code }),
				RequestedResend: ({ request }) => VerifyMessage.RequestedResend({ request }),
				RequestedChangeEmail: () => VerifyMessage.RequestedChangeEmail(),
			},
		}),
})

// ---------------------------------------------------------------------------

const InviteMessage = UiSchema.TaggedEnum({
	RequestedAccept: {},
	RequestedDecline: {},
	RequestedSwitchAccount: {},
	CompletedSettle: { request: Schema.String },
})

const inviter = worstCase
	? { id: "u-maximiliana", name: "Maximiliana Oyelaran-Featherstonehaugh", email: "maximiliana.oyelaran-featherstonehaugh@consolidated-logistics.example" }
	: { id: "u-marcus", name: "Marcus Chen", email: "marcus@larkspur.studio" }

export const AcceptInvitePreview = Html.component({
	name: "AcceptInvitePreview",
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), switched: Schema.Boolean }),
	message: InviteMessage,
}).make({
	init: () => ({ outcome: null, switched: false }),
	update: {
		RequestedAccept: ($) => $.evolve({ outcome: pending("accept") }).run(settle("accept")),
		RequestedDecline: ($) => $.evolve({ outcome: pending("decline") }).run(settle("decline", 700)),
		RequestedSwitchAccount: ($) => $.evolve({ switched: true }),
		CompletedSettle: ($, { request }) => $.evolve({ outcome: accepted(request) }),
	},
	view: (h, { outcome, switched }) => {
		const state = previewState("signed-in")
		const signedInAs =
			state === "signed-out" ? null
				: state === "other" && !switched ? { id: "u-ada-home", name: "Ada Okafor", email: "ada.okafor@homemail.example" }
					: { id: "u-ada", name: "Ada Okafor", email: "ada@larkspur.studio" }
		return AcceptInvite(h, {
			props: {
				brand,
				workspace: worstCase ? { name: "Consolidated Logistics Holdings — North American Freight Operations", members: 1284 } : { name: "Larkspur Studio", members: 24 },
				inviter,
				role: "Editor",
				invitedEmail: "ada@larkspur.studio",
				signedInAs,
				status: state === "expired" ? "expired" : "open",
				links: { signIn: "#sign-in", signUp: "#sign-up", workspace: "#workspace" },
				outcome,
			},
			onEmit: {
				RequestedAccept: () => InviteMessage.RequestedAccept(),
				RequestedDecline: () => InviteMessage.RequestedDecline(),
				RequestedSwitchAccount: () => InviteMessage.RequestedSwitchAccount(),
			},
		})
	},
})
