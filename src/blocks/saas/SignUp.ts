import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema } from "effect"
import { Button } from "../../Button.ts"
import { Checkbox } from "../../Checkbox.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { FormField, Input } from "../../FormControls.ts"
import { sx, liveRegion } from "../../Sx.ts"
import { color, font, space, weight, leading } from "../../tokens.stylex.ts"
import { AuthFrame, AuthHeader, authStyles, Brand, FormAlert, LegalLinks, OrDivider, Testimonial, TextLink } from "./AuthFrame.ts"
import { AuthProvider, providerIcons, emailProblem, errorOf, FocusById, isPending, refusal, requiredProblem } from "./form.ts"
import { PathIcon } from "./Icons.ts"
import { MIN_PASSWORD, PasswordInput, StrengthMeter } from "./Password.ts"
import { localeSource } from "../../Locale.ts"

// Make an account: name, work email and a new password with a strength meter, and the terms to
// agree to. The meter advises; the rule is MIN_PASSWORD characters. The app makes the account
// (`RequestedSignUp`) and passes back its answer: a refusal ("That email already has an account")
// shows above the form, and an accepted one is the app's cue to show "Verify your email".

export const SignUpProps = /* @__PURE__ */ Schema.Struct({
	brand: Brand,
	providers: Schema.optional(Schema.Array(AuthProvider)),
	links: Schema.Struct({ signIn: Schema.String }),
	/** the terms and privacy policy the checkbox agrees to */
	legal: LegalLinks,
	testimonial: Schema.optional(Testimonial),
	/** the app's answer: request `sign-up` or `provider:<id>` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type SignUpProps = typeof SignUpProps.Type

export const SignUpModel = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	email: Schema.String,
	password: Schema.String,
	shown: Schema.Boolean,
	terms: Schema.Boolean,
	tried: Schema.Boolean,
	edited: Schema.Boolean,
})
export type SignUpModel = typeof SignUpModel.Type

export const SignUpMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedName: { name: Schema.String },
	UpdatedEmail: { email: Schema.String },
	UpdatedPassword: { password: Schema.Redacted(Schema.String) },
	ToggledShown: {},
	ToggledTerms: { checked: Schema.Boolean },
	ClickedProvider: { provider: Schema.String },
	SubmittedForm: {},
})

export const SignUpEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedSignUp: { name: Schema.String, email: Schema.String, password: Schema.Redacted(Schema.String) },
	RequestedProvider: { provider: Schema.String },
})

const NameInput = /* @__PURE__ */ Html.ref("SignUp.name", "input")
const EmailInput = /* @__PURE__ */ Html.ref("SignUp.email", "input")
const PasswordField = /* @__PURE__ */ Html.ref("SignUp.password", "input")
const silent = () => Component.noop

/** What's wrong with each field, in the order they're filled. */
export const signUpProblems = (model: Pick<SignUpModel, "name" | "email" | "password" | "terms">) => ({
	name: requiredProblem(model.name, "Enter your name."),
	email: emailProblem(model.email),
	password:
		model.password === "" ? "Choose a password."
			: Array.from(model.password).length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.`
				: undefined,
	terms: model.terms ? undefined : "Agree to the terms to make an account.",
})

const styles = stylex.create({
	providers: { display: "grid", gap: space.md },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	field: { display: "grid", gap: space.sm },
	label: { fontWeight: weight.medium, fontSize: font.sm, color: color.fg },
	terms: { display: "grid", gap: space.sm },
	termsRow: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.md, alignItems: "start" },
	termsText: { fontSize: font.sm, lineHeight: leading.body, color: color.muted, cursor: "pointer" },
})

export const SignUp = /* @__PURE__ */ Html.component({
	name: "SignUp",
	props: SignUpProps,
	model: SignUpModel,
	message: SignUpMessage,
	events: SignUpEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, password: "", shown: false, tried: false }),
}).make({
	init: () => ({ name: "", email: "", password: "", shown: false, terms: false, tried: false, edited: false }),
	update: {
		UpdatedName: ($, { name }) => $.evolve({ name, edited: true }),
		UpdatedEmail: ($, { email }) => $.evolve({ email, edited: true }),
		UpdatedPassword: ($, { password }) => $.evolve({ password: Redacted.value(password), edited: true }),
		ToggledShown: ($) => $.evolve({ shown: (s) => !s }),
		ToggledTerms: ($, { checked }) => $.evolve({ terms: checked, edited: true }),
		ClickedProvider: ($, { provider }) => (isPending($.props.outcome) ? $.model : $.emit(SignUpEvents.RequestedProvider({ provider }))),
		SubmittedForm: ($) => {
			if (isPending($.props.outcome)) return $.model
			const found = signUpProblems($.model)
			const tried = $.evolve({ tried: true })
			if (found.name !== undefined) return tried.run(HtmlCommand.focus(NameInput, silent))
			if (found.email !== undefined) return tried.run(HtmlCommand.focus(EmailInput, silent))
			if (found.password !== undefined) return tried.run(HtmlCommand.focus(PasswordField, silent))
			if (found.terms !== undefined) return tried.run(FocusById.make({ id: "sign-up-terms" }))
			return $.evolve({ tried: true, edited: false }).emit(
				SignUpEvents.RequestedSignUp({ name: $.model.name.trim(), email: $.model.email.trim(), password: Redacted.make($.model.password) }),
			)
		},
	},
	view: (h, model) => {
		const props = h.props
		const outcome = props.outcome ?? null
		const busy = isPending(outcome)
		const found = model.tried ? signUpProblems(model) : { name: undefined, email: undefined, password: undefined, terms: undefined }
		const refused = model.edited ? null : refusal(outcome)
		const providers = props.providers ?? []
		return AuthFrame(h, {
			brand: props.brand,
			testimonial: props.testimonial,
			footer: h.p.attrs(sx(authStyles.foot)).children("Already have an account? ", TextLink(h, props.links.signIn).children("Sign in")),
			children: [
				AuthHeader(h, { title: "Create your account", lede: "Free for 14 days. No card needed." }),
				providers.length > 0 && h.div.attrs(sx(styles.providers)).children(
					providers.map((provider) =>
						Button(h, { emphasis: "outline", size: "lg", style: authStyles.full })
							.key(provider.id)
							.disabled(busy)
							.on("click", SignUpMessage.ClickedProvider({ provider: provider.id }))
							.children(PathIcon(h, providerIcons[provider.icon], 18), isPending(outcome, `provider:${provider.id}`) ? "Opening…" : provider.label),
					),
				),
				providers.length > 0 && OrDivider(h, "or use your email"),
				h.form
					.attrs({ novalidate: "", "aria-label": "Create your account", ...sx(authStyles.form) })
					.on("submit", SignUpMessage.SubmittedForm())
					.children(
						refused !== null && FormAlert(h, { tone: "danger", text: refused }),
						FormField(h, { id: "sign-up-name", label: "Full name", ...errorOf(found.name) }, (attrs) =>
							Input(h, { invalid: found.name !== undefined })
								.ref(NameInput)
								.attrs({ ...attrs, name: "name", autocomplete: "name", placeholder: "Ada Lovelace" })
								.value(model.name)
								.on("input", ({ value }) => SignUpMessage.UpdatedName({ name: value })),
						),
						FormField(h, { id: "sign-up-email", label: "Work email", ...errorOf(found.email) }, (attrs) =>
							Input(h, { invalid: found.email !== undefined })
								.ref(EmailInput)
								.attrs({ ...attrs, type: "email", name: "email", autocomplete: "email", placeholder: "name@company.com", spellcheck: "false", autocapitalize: "off" })
								.value(model.email)
								.on("input", ({ value }) => SignUpMessage.UpdatedEmail({ email: value })),
						),
						h.div.attrs(sx(styles.field)).children(
							h.label.attrs({ for: "sign-up-password", ...sx(styles.label) }).children("Password"),
							PasswordInput(h, {
								field: {
									id: "sign-up-password",
									"aria-describedby": found.password === undefined ? "sign-up-password-strength" : "sign-up-password-error sign-up-password-strength",
									"aria-invalid": found.password === undefined ? undefined : "true",
								},
								ref: PasswordField,
								value: model.password,
								shown: model.shown,
								autocomplete: "new-password",
								onInput: (value) => SignUpMessage.UpdatedPassword({ password: Redacted.make(value) }),
								onToggleShown: SignUpMessage.ToggledShown(),
							}),
							h.p.attrs({ id: "sign-up-password-error", role: "status", ...sx(liveRegion.quiet, styles.error) }).children(found.password !== undefined ? found.password : null),
							StrengthMeter(h, model.password, "sign-up-password-strength"),
						),
						h.div.attrs(sx(styles.terms)).children(
							h.div.attrs(sx(styles.termsRow)).children(
								Checkbox(h, {
									key: "terms",
									checked: model.terms,
									required: true,
									onToggle: (checked) => SignUpMessage.ToggledTerms({ checked }),
									field: {
										id: "sign-up-terms",
										"aria-describedby": found.terms === undefined ? undefined : "sign-up-terms-error",
										"aria-invalid": found.terms === undefined ? undefined : "true",
									},
								}),
								h.label.attrs({ for: "sign-up-terms", ...sx(styles.termsText) }).children(
									"I agree to the ",
									TextLink(h, props.legal.terms).children("Terms"),
									" and ",
									TextLink(h, props.legal.privacy).children("Privacy Policy"),
									".",
								),
							),
							h.p.attrs({ id: "sign-up-terms-error", role: "status", ...sx(liveRegion.quiet, styles.error) }).children(found.terms !== undefined ? found.terms : null),
						),
						Button(h, { tone: "primary", size: "lg", type: "submit", style: authStyles.full })
							.attr("aria-disabled", busy ? "true" : undefined)
							.children(isPending(outcome, "sign-up") ? "Creating account…" : "Create account"),
					),
			],
		})
	},
})
