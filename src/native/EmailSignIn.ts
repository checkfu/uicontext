import * as Native from "@effect/ui-native/Native"
import { Redacted } from "effect"
import { CODE_LENGTH, emailFieldProblem, EmailSignInLogic, EmailSignInMessage } from "../EmailSignIn.core.ts"
import { labels } from "../locale/labels.ts"
import { emailSignInLabels } from "../locale/en/emailSignIn.ts"
import { Button } from "./Button.ts"
import { OneTimeCode } from "./OneTimeCode.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export { Auth, AuthRefused, EmailSignInEvents, EmailSignInProps, emailSignInLayer, Invitation, sampleAuth, SignedIn } from "../EmailSignIn.core.ts"

// Email sign-in on a phone: the same steps and `Auth` service as the browser's (../EmailSignIn.core.ts).
// The keyboard offers the email address, and the code field fills from the message when the
// system offers it.

const { t } = labels(emailSignInLabels)

const styles = themed((t) => ({
	root: { gap: t.space.xl },
	head: { gap: t.space.xs },
	title: { ...t.type.body, fontSize: t.font.xl, lineHeight: undefined, fontWeight: t.weight.semibold, color: t.color.fg },
	lead: { ...t.type.body, color: t.color.muted },
	notice: { ...t.type.body, color: t.color.fg },
	form: { gap: t.space.md },
	error: { ...t.type.meta, color: t.color.danger },
	status: { ...t.type.meta, color: t.color.muted },
	links: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
} as const))

export const EmailSignIn = Native.component(EmailSignInLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const invite = props.invitation
		const title = model.step !== "email"
			? t(h, "emailSignIn.checkEmail")
			: invite !== undefined
				? t(h, "emailSignIn.join", { workspace: invite.workspace })
				: t(h, "emailSignIn.signInTo", { app: props.app })
		const lead = model.step !== "email"
			? t(h, model.step === "code" ? "emailSignIn.sentCode" : "emailSignIn.sentLink", { email: model.email.trim() })
			: invite !== undefined
				? invite.inviter !== undefined
					? t(h, invite.role === undefined ? "emailSignIn.invitedBy" : "emailSignIn.invitedByAs", { name: invite.inviter, role: invite.role ?? "" })
					: t(h, "emailSignIn.invited")
				: t(h, "emailSignIn.lead")
		const refusal = model.refusal !== null && model.step !== "code" && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(model.refusal)
		const again = h.view.style(s.links).children(
			Button(h, { label: t(h, model.step === "link" ? "emailSignIn.sendLinkAgain" : "emailSignIn.sendCodeAgain"), size: "sm", emphasis: "ghost", disabled: model.busy, onPress: EmailSignInMessage.ClickedSendAgain(), testID: "send-again" }),
			Button(h, { label: t(h, "emailSignIn.useAnotherEmail"), size: "sm", emphasis: "ghost", onPress: EmailSignInMessage.ClickedChangeEmail(), testID: "change-email" }),
		)
		const sentAgain = model.resent && h.text.style(s.status).prop("accessibilityLiveRegion", "polite").children(t(h, "emailSignIn.sentAgain"))
		const problem = emailFieldProblem(model)
		return h.view.style(s.root).prop("testID", "email-sign-in").children(
			props.signedOut === true && model.step === "email" && h.text.style(s.notice).prop("accessibilityLiveRegion", "polite").children(t(h, "emailSignIn.signedOut")),
			h.view.style(s.head).children(
				h.text.style(s.title).prop("role", "heading").children(title),
				h.text.style(s.lead).children(lead),
			),
			model.step === "email"
				? h.view.style(s.form).children(
						TextField(h, {
							key: "email",
							label: t(h, "emailSignIn.email"),
							value: model.email,
							placeholder: t(h, "emailSignIn.placeholder"),
							keyboard: "email-address",
							autoCapitalize: "none",
							returnKey: "go",
							onChange: (email) => EmailSignInMessage.UpdatedEmail({ email }),
							onSubmit: EmailSignInMessage.SubmittedEmail(),
							testID: "email",
							...(problem === undefined ? {} : { error: problem }),
						}),
						refusal,
						Button(h, { label: t(h, "emailSignIn.continue"), emphasis: "solid", busy: model.busy, busyLabel: t(h, "emailSignIn.sending"), onPress: EmailSignInMessage.SubmittedEmail(), testID: "continue" }),
					)
				: model.step === "code"
					? h.view.style(s.form).children(
							OneTimeCode(h, {
								key: "code",
								label: t(h, "emailSignIn.code"),
								value: model.code,
								length: CODE_LENGTH,
								onChange: (code) => EmailSignInMessage.UpdatedCode({ code }),
								onComplete: () => EmailSignInMessage.SubmittedCode(),
								testID: "code",
								...(model.refusal === null ? {} : { error: model.refusal }),
							}),
							Button(h, {
								label: t(h, invite === undefined ? "emailSignIn.signIn" : "emailSignIn.joinButton"),
								emphasis: "solid",
								busy: model.busy,
								busyLabel: t(h, "emailSignIn.checking"),
								disabled: Redacted.value(model.code).length < CODE_LENGTH,
								onPress: EmailSignInMessage.SubmittedCode(),
								testID: "verify",
							}),
							again,
							sentAgain,
						)
					: h.view.style(s.form).children(refusal, again, sentAgain),
		)
	},
})
