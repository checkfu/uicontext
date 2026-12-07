import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../Button.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { sx } from "../../Sx.ts"
import { color, font, space } from "../../tokens.stylex.ts"
import { AuthFrame, AuthHeader, authStyles, Brand, FormAlert, TextButton } from "./AuthFrame.ts"
import { CodeField, CodeInputRef } from "./CodeField.ts"
import { clock, isPending, outcomeOf, WaitOneSecond } from "./form.ts"
import { localeSource } from "../../Locale.ts"
import { checkIcon, mailIcon } from "./Icons.ts"

// Verify an email: the code from the email (or its link, which the app handles on its own route),
// typed here and checked as soon as six digits are in. "Send a new code" waits out a countdown that
// starts when the screen opens, since an email was just sent, and again after each resend.

export const VerifyEmailProps = /* @__PURE__ */ Schema.Struct({
	brand: Brand,
	email: Schema.String,
	/** seconds before a new code may be sent; 30 by default */
	resendAfter: Schema.optional(Schema.Number),
	/** the app's answer to the `request` a `RequestedVerify` or `RequestedResend` carried */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type VerifyEmailProps = typeof VerifyEmailProps.Type

export const VerifyEmailModel = /* @__PURE__ */ Schema.Struct({
	code: Schema.String,
	tried: Schema.Boolean,
	attempt: Schema.Number,
	wait: Schema.Number,
	/** the last request: checking a code or sending a new one */
	last: Schema.Literals(["verify", "resend", "none"]),
})
export type VerifyEmailModel = typeof VerifyEmailModel.Type

export const VerifyEmailMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ChangedCode: { code: Schema.String },
	FilledCode: { code: Schema.String },
	SubmittedForm: {},
	ClickedResend: {},
	ClickedChangeEmail: {},
	Ticked: { left: Schema.Number },
})

export const VerifyEmailEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedVerify: { request: Schema.String, code: Schema.String },
	RequestedResend: { request: Schema.String },
	/** the email is wrong: go back and change it */
	RequestedChangeEmail: {},
})

const tick = (left: number) => WaitOneSecond.make({ left }).pipe(Command.map((left) => VerifyEmailMessage.Ticked({ left })))
const silent = () => Component.noop

const styles = stylex.create({
	field: { display: "grid", gap: space.sm },
	error: { margin: 0, color: color.danger, fontSize: font.sm, textAlign: "center" },
	resend: { margin: 0, textAlign: "center", fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
})

export const VerifyEmail = /* @__PURE__ */ Html.component({
	name: "VerifyEmail",
	props: VerifyEmailProps,
	model: VerifyEmailModel,
	message: VerifyEmailMessage,
	events: VerifyEmailEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, code: "", tried: false }),
}).make({
	init: ($) => {
		const wait = $.props.resendAfter ?? 30
		return $.set({ code: "", tried: false, attempt: 0, wait, last: "none" }).run(tick(wait))
	},
	update: {
		ChangedCode: ($, { code }) => $.evolve({ code, tried: false }),
		FilledCode: ($, { code }) => {
			if (isPending($.props.outcome)) return $.model
			const attempt = $.model.attempt + 1
			return $.evolve({ code, tried: true, attempt, last: "verify" }).emit(VerifyEmailEvents.RequestedVerify({ request: `verify:${attempt}`, code }))
		},
		SubmittedForm: ($) => {
			if (isPending($.props.outcome)) return $.model
			if ($.model.code.length < 6) return $.evolve({ tried: true, last: "verify" }).run(HtmlCommand.focus(CodeInputRef, silent))
			const attempt = $.model.attempt + 1
			return $.evolve({ tried: true, attempt, last: "verify" }).emit(VerifyEmailEvents.RequestedVerify({ request: `verify:${attempt}`, code: $.model.code }))
		},
		ClickedResend: ($) => {
			if (isPending($.props.outcome) || $.model.wait > 0) return $.model
			const attempt = $.model.attempt + 1
			const wait = $.props.resendAfter ?? 30
			return $.evolve({ attempt, wait, last: "resend", code: "", tried: false })
				.emit(VerifyEmailEvents.RequestedResend({ request: `resend:${attempt}` }))
				.run(tick(wait))
		},
		ClickedChangeEmail: ($) => $.emit(VerifyEmailEvents.RequestedChangeEmail()),
		Ticked: ($, { left }) => (left > 0 ? $.evolve({ wait: left }).run(tick(left)) : $.evolve({ wait: 0 })),
	},
	view: (h, model) => {
		const props = h.props
		const verify = outcomeOf(props.outcome, `verify:${model.attempt}`)
		const resend = outcomeOf(props.outcome, `resend:${model.attempt}`)
		if (verify?._tag === "Accepted") {
			return AuthFrame(h, {
				brand: props.brand,
				children: [AuthHeader(h, { icon: checkIcon, title: "Email verified", lede: ["Thanks. ", h.strong.attrs(sx(authStyles.strong)).children(props.email), " is confirmed."] })],
			})
		}
		const short = model.tried && model.last === "verify" && model.code.length < 6
		const problem = short ? "Enter all 6 digits." : model.tried && verify?._tag === "Refused" ? verify.reason : undefined
		return AuthFrame(h, {
			brand: props.brand,
			children: [
				AuthHeader(h, {
					icon: mailIcon,
					title: "Verify your email",
					lede: ["We sent a 6-digit code to ", h.strong.attrs(sx(authStyles.strong)).children(props.email), ". Enter it below, or open the link in the email."],
				}),
				resend?._tag === "Accepted" && FormAlert(h, { tone: "success", text: "Sent a new code. The old one no longer works." }),
				resend?._tag === "Refused" && FormAlert(h, { tone: "danger", text: resend.reason }),
				h.form
					.attrs({ novalidate: "", "aria-label": "Verify your email", ...sx(authStyles.form) })
					.on("submit", VerifyEmailMessage.SubmittedForm())
					.children(
						h.div.attrs(sx(styles.field)).children(
							CodeField(h, {
								props: { id: "verify-code", value: model.code, label: "Code from the email", invalid: problem !== undefined, ...(problem === undefined ? {} : { describedBy: "verify-code-error" }) },
								onEmit: { RequestedChange: ({ value }) => VerifyEmailMessage.ChangedCode({ code: value }), RequestedFill: ({ value }) => VerifyEmailMessage.FilledCode({ code: value }) },
							}),
							problem !== undefined && h.p.attrs({ id: "verify-code-error", role: "alert", ...sx(styles.error) }).children(problem),
						),
						Button(h, { tone: "primary", size: "lg", type: "submit", style: authStyles.full })
							.attr("aria-disabled", isPending(verify) ? "true" : undefined)
							.children(isPending(verify) ? "Checking…" : "Verify email"),
					),
				h.p.attrs(sx(styles.resend)).children(
					"Didn’t get it? ",
					isPending(resend)
						? "Sending…"
						: model.wait > 0
							? h.span.attrs({ "aria-live": "off" }).children(`Send a new code in ${clock(model.wait)}`)
							: TextButton(h).on("click", VerifyEmailMessage.ClickedResend()).children("Send a new code"),
				),
				h.p.attrs(sx(authStyles.foot)).children(
					"Wrong address? ",
					TextButton(h, true).on("click", VerifyEmailMessage.ClickedChangeEmail()).children("Change email"),
				),
			],
		})
	},
})
