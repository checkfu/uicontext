import { Component, Mount } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Redacted } from "effect"
import { CODE_LENGTH, emailFieldProblem, EmailSignInLogic, EmailSignInMessage } from "./EmailSignIn.core.ts"
import { buttonStyle } from "./Button.ts"
import { field } from "./FormControls.ts"
import { labels } from "./Locale.ts"
import { emailSignInLabels } from "./locale/en/emailSignIn.ts"
import { OneTimeCode } from "./OneTimeCode.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, font, space, weight } from "./tokens.stylex.ts"

export {
	Auth,
	AuthRefused,
	EmailSignInEvents,
	EmailSignInProps,
	emailSignInLayer,
	Invitation,
	sampleAuth,
	SignedIn,
	SendSignIn,
	VerifySignIn,
} from "./EmailSignIn.core.ts"

// Email sign-in: an email, then a six-digit code or a link, with no password. Joining by invitation
// names the workspace and who asked; after a sign-out it says so first. The screen asks the app's
// `Auth` service itself (./domain/Auth.ts) and emits `SignedIn` once the code checks out.
//
//   EmailSignIn(h, { key: "sign-in", props: { app: "Northstar", invitation }, onEmit: { SignedIn: ({ signedIn }) => Msg.SignedIn({ signedIn }) } })

const { t } = labels(emailSignInLabels)

const EmailField = /* @__PURE__ */ Html.ref("EmailSignIn.email", "input")
const silent = () => Component.noop

// the code boxes take focus as they appear, so the code can be typed or pasted straight away
const FocusFirstBox = /* @__PURE__ */ Mount.make("EmailSignIn.FocusFirstBox", {}, (node: HTMLElement) =>
	Effect.sync(() => node.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus({ preventScroll: true })).pipe(Effect.as(Component.noop)))

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.xl, inlineSize: "min(100%, 22rem)", marginInline: "auto" },
	head: { display: "flex", flexDirection: "column", gap: space.xs },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, color: color.fg, textWrap: "balance" },
	lead: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	notice: { margin: 0, fontSize: font.sm, color: color.fg },
	form: { display: "flex", flexDirection: "column", gap: space.md },
	label: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	full: { inlineSize: "100%", justifyContent: "center" },
	links: { display: "flex", flexWrap: "wrap", gap: space.sm, alignItems: "center" },
	status: { margin: 0, fontSize: font.sm, color: color.muted },
})

export const EmailSignIn = /* @__PURE__ */ Html.component(EmailSignInLogic).make({
	update: {
		ClickedChangeEmail: ($) => $.run(HtmlCommand.focus(EmailField, silent)),
	},
	view: (h, model) => {
		const props = h.props
		const invite = props.invitation
		const problem = emailFieldProblem(model)
		const emailId = h.id("email")
		const errorId = h.id("email-error")
		const title = invite !== undefined ? t(h, "emailSignIn.join", { workspace: invite.workspace }) : t(h, "emailSignIn.signInTo", { app: props.app })
		const lead =
			invite !== undefined
				? invite.inviter !== undefined
					? t(h, invite.role === undefined ? "emailSignIn.invitedBy" : "emailSignIn.invitedByAs", { name: invite.inviter, role: invite.role ?? "" })
					: t(h, "emailSignIn.invited")
				: t(h, "emailSignIn.lead")
		const refusal = model.refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.refusal)
		const again = h.div.attrs(sx(styles.links)).children(
			h.button
				.attrs({ type: "button", "aria-disabled": model.busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
				.on("click", EmailSignInMessage.ClickedSendAgain())
				.children(t(h, model.step === "link" ? "emailSignIn.sendLinkAgain" : "emailSignIn.sendCodeAgain")),
			h.button
				.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
				.on("click", EmailSignInMessage.ClickedChangeEmail())
				.children(t(h, "emailSignIn.useAnotherEmail")),
		)
		const sentAgain = h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.status) }).children(model.resent ? t(h, "emailSignIn.sentAgain") : null)

		const body =
			model.step === "email"
				? h.form
						.attrs({ noValidate: true, ...sx(styles.form) })
						.on("submit", EmailSignInMessage.SubmittedEmail())
						.children(
							h.label.attrs({ for: emailId, ...sx(styles.label) }).children(t(h, "emailSignIn.email")),
							h.input
								.ref(EmailField)
								.attrs({
									id: emailId,
									type: "email",
									name: "email",
									autocomplete: "email",
									inputmode: "email",
									placeholder: t(h, "emailSignIn.placeholder"),
									"aria-invalid": problem === undefined ? undefined : "true",
									"aria-describedby": problem === undefined ? undefined : errorId,
									...sx(field.input),
								})
								.value(model.email)
								.on("input", ({ value }) => EmailSignInMessage.UpdatedEmail({ email: value })),
							problem !== undefined && h.p.attrs({ id: errorId, ...sx(styles.error) }).children(problem),
							refusal,
							h.button
								.attrs({ type: "submit", "aria-disabled": model.busy ? "true" : undefined, ...sx(...buttonStyle({ emphasis: "solid" }), styles.full) })
								.children(t(h, model.busy ? "emailSignIn.sending" : "emailSignIn.continue")),
						)
				: model.step === "code"
					? h.form
							.attrs(sx(styles.form))
							.onMount(FocusFirstBox({}))
							.on("submit", EmailSignInMessage.SubmittedCode())
							.children(
								OneTimeCode(h, {
									key: "code",
									label: t(h, "emailSignIn.code"),
									value: model.code,
									length: CODE_LENGTH,
									name: "code",
									onChange: (code) => EmailSignInMessage.UpdatedCode({ code }),
									onComplete: () => EmailSignInMessage.SubmittedCode(),
									...(model.refusal === null ? {} : { error: model.refusal }),
								}),
								h.button
									.attrs({
										type: "submit",
										"aria-disabled": model.busy || Redacted.value(model.code).length < CODE_LENGTH ? "true" : undefined,
										...sx(...buttonStyle({ emphasis: "solid" }), styles.full),
									})
									.children(t(h, model.busy ? "emailSignIn.checking" : invite === undefined ? "emailSignIn.signIn" : "emailSignIn.joinButton")),
								again,
								sentAgain,
							)
					: h.div.attrs(sx(styles.form)).children(refusal, again, sentAgain)

		return h.section.attrs({ "aria-labelledby": h.id("title"), ...sx(styles.root) }).children(
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.notice) }).children(props.signedOut === true && model.step === "email" ? t(h, "emailSignIn.signedOut") : null),
			h.div.attrs(sx(styles.head)).children(
				h.h1.attrs({ id: h.id("title"), ...sx(styles.title) }).children(model.step === "email" ? title : t(h, "emailSignIn.checkEmail")),
				h.p.attrs(sx(styles.lead)).children(
					model.step === "email" ? lead : t(h, model.step === "code" ? "emailSignIn.sentCode" : "emailSignIn.sentLink", { email: model.email.trim() }),
				),
			),
			body,
		)
	},
})
