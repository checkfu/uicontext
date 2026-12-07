import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema } from "effect"
import { Button } from "../../Button.ts"
import { Checkbox } from "../../Checkbox.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { FormField, Input } from "../../FormControls.ts"
import { sx, liveRegion } from "../../Sx.ts"
import { color, font, space, weight } from "../../tokens.stylex.ts"
import { AuthFrame, AuthHeader, authStyles, Brand, FormAlert, LegalLinks, OrDivider, Testimonial, TextButton, TextLink } from "./AuthFrame.ts"
import { AuthProvider, providerIcons, emailProblem, isPending, outcomeOf, refusal, requiredProblem } from "./form.ts"
import { PathIcon, mailIcon } from "./Icons.ts"
import { PasswordInput } from "./Password.ts"
import { localeSource } from "../../Locale.ts"

// Sign in: a passkey or single sign-on first when the app offers them, then email and password, or
// a one-time link by email. The app does the signing in: the screen asks (`RequestedSignIn`,
// `RequestedLink`, `RequestedProvider`) and shows the answer it passes back as `outcome`. A link
// that was sent turns the card into "Check your email", with a way to send it again.
//
//   SignIn(h, {
//     props: { brand, links: { forgotPassword: "/forgot", signUp: "/sign-up" }, outcome: model.outcome },
//     onEmit: { RequestedSignIn: ({ email, password, remember }) => Msg.RequestedSignIn({ ... }), ... },
//   })

export const SignInProps = /* @__PURE__ */ Schema.Struct({
	brand: Brand,
	/** sign-in methods above the form: a passkey, single sign-on */
	providers: Schema.optional(Schema.Array(AuthProvider)),
	/** offer a one-time sign-in link by email */
	magicLink: Schema.optional(Schema.Boolean),
	links: Schema.Struct({ forgotPassword: Schema.String, signUp: Schema.optional(Schema.String) }),
	legal: Schema.optional(LegalLinks),
	/** splits the screen, with a customer's words beside the form */
	testimonial: Schema.optional(Testimonial),
	/**
	 * the app's answer: request `sign-in`, `provider:<id>`, or the `request` a `RequestedLink`
	 * carried. A refusal shows its reason; an accepted link shows "Check your email".
	 */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type SignInProps = typeof SignInProps.Type

export const SignInModel = /* @__PURE__ */ Schema.Struct({
	email: Schema.String,
	password: Schema.String,
	shown: Schema.Boolean,
	remember: Schema.Boolean,
	mode: Schema.Literals(["password", "link"]),
	/** a submit was tried, so fields show what's wrong */
	tried: Schema.Boolean,
	/** the person edited a field since the last refusal, so it no longer applies */
	edited: Schema.Boolean,
	/** counts link requests: each carries `link:<n>`, so an answer to an older one is ignored */
	attempt: Schema.Number,
	/** the last link request was "send it again", from the Check your email card */
	resending: Schema.Boolean,
})
export type SignInModel = typeof SignInModel.Type

export const SignInMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedEmail: { email: Schema.String },
	UpdatedPassword: { password: Schema.Redacted(Schema.String) },
	ToggledShown: {},
	ToggledRemember: { checked: Schema.Boolean },
	ClickedUseLink: {},
	ClickedUsePassword: {},
	ClickedProvider: { provider: Schema.String },
	SubmittedForm: {},
	ClickedSendAgain: {},
	ClickedChangeEmail: {},
})

export const SignInEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedSignIn: { email: Schema.String, password: Schema.Redacted(Schema.String), remember: Schema.Boolean },
	/** email a one-time sign-in link; answered the same whether or not the email has an account */
	RequestedLink: { request: Schema.String, email: Schema.String },
	RequestedProvider: { provider: Schema.String },
})

const EmailInput = /* @__PURE__ */ Html.ref("SignIn.email", "input")
const PasswordField = /* @__PURE__ */ Html.ref("SignIn.password", "input")
const silent = () => Component.noop

const problems = (model: SignInModel) => ({
	email: emailProblem(model.email),
	password: model.mode === "password" ? requiredProblem(model.password, "Enter your password.") : undefined,
})

const styles = stylex.create({
	providers: { display: "flex", flexDirection: "column", gap: space.md },
	options: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	labelRow: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
	label: { fontWeight: weight.medium, fontSize: font.sm, color: color.fg },
	small: { fontSize: font.sm },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	field: { display: "grid", gap: space.sm },
	sentActions: { display: "flex", flexDirection: "column", gap: space.md, alignItems: "center" },
})

export const SignIn = /* @__PURE__ */ Html.component({
	name: "SignIn",
	props: SignInProps,
	model: SignInModel,
	message: SignInMessage,
	events: SignInEvents,
	reads: { locale: localeSource },
	// a password never reaches history
	restore: (model) => ({ ...model, password: "", shown: false, tried: false }),
}).make({
	init: () => ({ email: "", password: "", shown: false, remember: true, mode: "password", tried: false, edited: false, attempt: 0, resending: false }),
	update: {
		UpdatedEmail: ($, { email }) => $.evolve({ email, edited: true }),
		UpdatedPassword: ($, { password }) => $.evolve({ password: Redacted.value(password), edited: true }),
		ToggledShown: ($) => $.evolve({ shown: (s) => !s }),
		ToggledRemember: ($, { checked }) => $.evolve({ remember: checked }),
		ClickedUseLink: ($) => $.evolve({ mode: "link", tried: false }),
		ClickedUsePassword: ($) => $.evolve({ mode: "password", tried: false }),
		ClickedProvider: ($, { provider }) =>
			isPending($.props.outcome) ? $.model : $.emit(SignInEvents.RequestedProvider({ provider })),
		SubmittedForm: ($) => {
			if (isPending($.props.outcome)) return $.model
			const found = problems($.model)
			if (found.email !== undefined) return $.evolve({ tried: true }).run(HtmlCommand.focus(EmailInput, silent))
			if (found.password !== undefined) return $.evolve({ tried: true }).run(HtmlCommand.focus(PasswordField, silent))
			const email = $.model.email.trim()
			const attempt = $.model.attempt + 1
			return $.model.mode === "link"
				? $.evolve({ tried: true, edited: false, attempt, resending: false }).emit(SignInEvents.RequestedLink({ request: `link:${attempt}`, email }))
				: $.evolve({ tried: true, edited: false }).emit(SignInEvents.RequestedSignIn({ email, password: Redacted.make($.model.password), remember: $.model.remember }))
		},
		ClickedSendAgain: ($) => {
			if (isPending($.props.outcome)) return $.model
			const attempt = $.model.attempt + 1
			return $.evolve({ attempt, resending: true }).emit(SignInEvents.RequestedLink({ request: `link:${attempt}`, email: $.model.email.trim() }))
		},
		// back to the form: a new attempt number leaves the app's answer about the old email behind
		ClickedChangeEmail: ($) =>
			$.evolve({ mode: "link", tried: false, email: "", attempt: (n) => n + 1, resending: false }).run(HtmlCommand.focus(EmailInput, silent)),
	},
	view: (h, model) => {
		const props = h.props
		const outcome = props.outcome ?? null
		const busy = isPending(outcome)
		const link = outcomeOf(outcome, `link:${model.attempt}`)
		const linkSent = model.mode === "link" && link !== null && (link._tag === "Accepted" || model.resending)
		const frame = { brand: props.brand, legal: props.legal, testimonial: props.testimonial }
		if (linkSent) {
			return AuthFrame(h, {
				...frame,
				children: [
					AuthHeader(h, {
						icon: mailIcon,
						title: "Check your email",
						lede: ["We sent a sign-in link to ", h.strong.attrs(sx(authStyles.strong)).children(model.email.trim()), ". It works once, for 15 minutes."],
					}),
					link?._tag === "Refused" && FormAlert(h, { tone: "danger", text: link.reason }),
					link?._tag === "Accepted" && model.resending && FormAlert(h, { tone: "success", text: "Sent a new link." }),
					h.div.attrs(sx(styles.sentActions)).children(
						Button(h, { emphasis: "outline", size: "lg", style: authStyles.full })
							.disabled(busy)
							.on("click", SignInMessage.ClickedSendAgain())
							.children(busy ? "Sending…" : "Send the link again"),
						TextButton(h, true).on("click", SignInMessage.ClickedChangeEmail()).children("Use a different email"),
					),
				],
			})
		}
		const found = model.tried ? problems(model) : { email: undefined, password: undefined }
		const refused = model.edited ? null : refusal(outcome)
		const byLink = model.mode === "link"
		const providers = props.providers ?? []
		return AuthFrame(h, {
			...frame,
			footer: props.links.signUp !== undefined && h.p.attrs(sx(authStyles.foot)).children(
				`New to ${props.brand.name}? `,
				TextLink(h, props.links.signUp).children("Create an account"),
			),
			children: [
				AuthHeader(h, { title: "Welcome back", lede: `Sign in to ${props.brand.name}.` }),
				providers.length > 0 && h.div.attrs(sx(styles.providers)).children(
					providers.map((provider) =>
						Button(h, { emphasis: "outline", size: "lg", style: authStyles.full })
							.key(provider.id)
							.disabled(busy)
							.on("click", SignInMessage.ClickedProvider({ provider: provider.id }))
							.children(PathIcon(h, providerIcons[provider.icon], 18), isPending(outcome, `provider:${provider.id}`) ? "Opening…" : provider.label),
					),
				),
				providers.length > 0 && OrDivider(h, "or use your email"),
				h.form
					.attrs({ novalidate: "", "aria-label": "Sign in", ...sx(authStyles.form) })
					.on("submit", SignInMessage.SubmittedForm())
					.children(
						refused !== null && FormAlert(h, { tone: "danger", text: refused }),
						FormField(h, { id: "sign-in-email", label: "Email", ...(found.email === undefined ? {} : { error: found.email }) }, (attrs) =>
							Input(h, { invalid: found.email !== undefined })
								.ref(EmailInput)
								.attrs({ ...attrs, type: "email", name: "email", autocomplete: "username", placeholder: "name@company.com", spellcheck: "false", autocapitalize: "off" })
								.value(model.email)
								.on("input", ({ value }) => SignInMessage.UpdatedEmail({ email: value })),
						),
						!byLink && h.div.attrs(sx(styles.field)).children(
							h.div.attrs(sx(styles.labelRow)).children(
								h.label.attrs({ for: "sign-in-password", ...sx(styles.label) }).children("Password"),
								h.span.attrs(sx(styles.small)).children(TextLink(h, props.links.forgotPassword, true, true).children("Forgot password?")),
							),
							PasswordInput(h, {
								field: {
									id: "sign-in-password",
									"aria-describedby": found.password === undefined ? undefined : "sign-in-password-error",
									"aria-invalid": found.password === undefined ? undefined : "true",
								},
								ref: PasswordField,
								value: model.password,
								shown: model.shown,
								autocomplete: "current-password",
								onInput: (value) => SignInMessage.UpdatedPassword({ password: Redacted.make(value) }),
								onToggleShown: SignInMessage.ToggledShown(),
							}),
							h.p.attrs({ id: "sign-in-password-error", role: "status", ...sx(liveRegion.quiet, styles.error) }).children(found.password !== undefined ? found.password : null),
						),
						!byLink && h.div.attrs(sx(styles.options)).children(
							Checkbox(h, { key: "remember", checked: model.remember, label: "Stay signed in for 30 days", onToggle: (checked) => SignInMessage.ToggledRemember({ checked }) }),
						),
						Button(h, { tone: "primary", size: "lg", type: "submit", style: authStyles.full })
							.attr("aria-disabled", busy ? "true" : undefined)
							.children(
								isPending(outcome, "sign-in") ? "Signing in…" : isPending(outcome, `link:${model.attempt}`) ? "Sending…" : byLink ? "Email me a sign-in link" : "Sign in",
							),
					),
				props.magicLink && h.p.attrs(sx(authStyles.foot)).children(
					byLink
						? TextButton(h, true).on("click", SignInMessage.ClickedUsePassword()).children("Use a password instead")
						: TextButton(h, true).on("click", SignInMessage.ClickedUseLink()).children("Email me a sign-in link instead"),
				),
			],
		})
	},
})
