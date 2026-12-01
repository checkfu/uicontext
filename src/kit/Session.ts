import { Command, Component, Query, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Option, Redacted, Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import { AsyncResult } from "effect/reactivity"
import { buttonStyle } from "../Button.ts"
import { Field, field } from "../Controls.ts"
import { sx } from "../Sx.ts"
import { color, font, space } from "../tokens.stylex.ts"

// The session, on packages/identity's routes: who is signed in (`Me`), signing in or making an account
// from the owner's claim link or an invitation (`AuthScreen`), and signing out (`SignOut`). Every app
// has the same routes, so every app uses these as they are, with its own words in `copy`.
//
//   GET  /api/auth/me           { claimed, member }
//   POST /api/auth/sign-in      { email, password }
//   POST /api/auth/sign-up      { email, name, password, claimCode? | invitation? }
//   POST /api/auth/sign-out
//   GET  /api/auth/invitation   ?id&code: { valid, email, role }

/** Refreshed whenever the session changes: sign-in, sign-up, sign-out. */
export const SessionTag = Query.Tag("session")

export const SignedInMember = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	email: Schema.String,
	/** the app's own role code ("owner", "admin", "member", …) */
	role: Schema.String,
})
export type SignedInMember = typeof SignedInMember.Type

export const MeResult = Schema.Struct({ claimed: Schema.Boolean, member: Schema.NullOr(SignedInMember) })
export type MeResult = typeof MeResult.Type

/** Who is signed in (from the session cookie), and whether the deployment has an owner yet. */
export class Me extends Query.Service<Me>()("session/Me", {
	success: MeResult,
	tags: [SessionTag],
	staleTime: "5 minutes",
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const http = yield* HttpClient.HttpClient
			return () =>
				http.get("/api/auth/me").pipe(
					Effect.flatMap(HttpClientResponse.schemaBodyJson(MeResult)),
					Effect.orElseSucceed(() => ({ claimed: true, member: null })),
				)
		}),
	)
}

/** Ends this browser's session. The session refreshes and the app shows sign-in. */
export class SignOut extends Command.Service<SignOut>()("session/SignOut", {
	invalidates: () => [SessionTag],
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const http = yield* HttpClient.HttpClient
			return () => http.execute(HttpClientRequest.post("/api/auth/sign-out")).pipe(Effect.ignore, Effect.as(Component.noop))
		}),
	)
}

/** How someone arrived: plain sign-in, the owner's claim link, or an invitation link. */
export const Arrival = Schema.Union([
	Schema.TaggedStruct("SignIn", {}),
	Schema.TaggedStruct("Claim", { code: Schema.Redacted(Schema.String) }),
	Schema.TaggedStruct("Join", { id: Schema.String, code: Schema.Redacted(Schema.String) }),
])
export type Arrival = typeof Arrival.Type

type RouteCode = string | Redacted.Redacted<string>

const protectCode = (code: RouteCode) => typeof code === "string" ? Redacted.make(code) : code

/** The arrival a route's claim or invitation link stands for. Accepts raw or already protected route codes. */
export const arrivalOf = (link: {
	readonly claim?: RouteCode | undefined
	readonly join?: { readonly id: string; readonly code: RouteCode | undefined } | undefined
}): Arrival =>
	link.claim !== undefined
		? { _tag: "Claim", code: protectCode(link.claim) }
		: link.join !== undefined && link.join.code !== undefined
			? { _tag: "Join", id: link.join.id, code: protectCode(link.join.code) }
			: { _tag: "SignIn" }

export const InvitationPreview = Schema.Union([
	Schema.Struct({ valid: Schema.Literal(true), email: Schema.NullOr(Schema.String), role: Schema.String }),
	Schema.Struct({ valid: Schema.Literal(false) }),
])
export type InvitationPreview = typeof InvitationPreview.Type

/** What an invitation link offers: the email it was sent to (if any) and the role. */
export class Invitation extends Query.Service<Invitation>()("session/Invitation", {
	args: { id: Schema.String, code: Schema.Redacted(Schema.String) },
	success: InvitationPreview,
	staleTime: "5 minutes",
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const http = yield* HttpClient.HttpClient
			return ({ id, code }) =>
				id === ""
					? Effect.succeed({ valid: false as const })
					: http
							.get(`/api/auth/invitation?id=${encodeURIComponent(id)}&code=${encodeURIComponent(Redacted.value(code))}`)
							.pipe(
								Effect.flatMap(HttpClientResponse.schemaBodyJson(InvitationPreview)),
								// can't tell: let them try, and the sign-up says what's wrong
								Effect.orElseSucceed(() => ({ valid: true as const, email: null, role: "" })),
							)
		}),
	)
}

export const AuthMessage = UiSchema.TaggedEnum({
	ChangedEmail: { email: Schema.String },
	ChangedName: { name: Schema.String },
	ChangedPassword: { password: Schema.Redacted(Schema.String) },
	SubmittedForm: {},
	SucceededAuth: {},
	FailedAuth: { reason: Schema.String },
})

const ErrorBody = Schema.Struct({ error: Schema.String })

const post = (path: string, body: unknown) =>
	Effect.gen(function* () {
		const http = yield* HttpClient.HttpClient
		const response = yield* http.execute(HttpClientRequest.post(path).pipe(HttpClientRequest.bodyJsonUnsafe(body)))
		if (response.status < 300) return AuthMessage.SucceededAuth()
		const error = yield* HttpClientResponse.schemaBodyJson(ErrorBody)(response).pipe(
			Effect.map((e) => e.error),
			Effect.orElseSucceed(() => "Something went wrong. Try again."),
		)
		return AuthMessage.FailedAuth({ reason: error })
	}).pipe(
		Effect.orElseSucceed(() => AuthMessage.FailedAuth({ reason: "Can't reach the server. Check your connection." })),
	)

/** Sign in, or make an account with a claim or invitation link. A success refreshes the session. */
export class Authenticate extends Command.Service<Authenticate>()("session/Authenticate", {
	args: { arrival: Arrival, email: Schema.String, name: Schema.String, password: Schema.Redacted(Schema.String) },
	success: AuthMessage,
	invalidates: () => [SessionTag],
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const http = yield* HttpClient.HttpClient
			return ({ arrival, email, name, password }) => {
				const secret = Redacted.value(password)
				const call =
					arrival._tag === "SignIn"
						? post("/api/auth/sign-in", { email, password: secret })
						: arrival._tag === "Claim"
							? post("/api/auth/sign-up", { email, name, password: secret, claimCode: Redacted.value(arrival.code) })
							: post("/api/auth/sign-up", {
									email,
									name,
									password: secret,
									invitation: { id: arrival.id, code: Redacted.value(arrival.code) },
								})
				return call.pipe(Effect.provideService(HttpClient.HttpClient, http))
			}
		}),
	)
}

const Words = Schema.Struct({ title: Schema.optional(Schema.String), lede: Schema.optional(Schema.String) })

/** The screen's words per arrival; each falls back to the neutral default. */
export const AuthCopy = Schema.Struct({
	claim: Schema.optional(Words),
	join: Schema.optional(Words),
	signIn: Schema.optional(
		Schema.Struct({
			title: Schema.optional(Schema.String),
			lede: Schema.optional(Schema.String),
			/** said when nobody has claimed the deployment yet */
			unclaimed: Schema.optional(Schema.String),
		}),
	),
	emailPlaceholder: Schema.optional(Schema.String),
})
export type AuthCopy = typeof AuthCopy.Type

export const AuthScreenProps = Schema.Struct({
	arrival: Arrival,
	claimed: Schema.Boolean,
	copy: Schema.optional(AuthCopy),
	/** the submit button: the accent (default), or solid neutral for apps that keep color for status */
	tone: Schema.optional(Schema.Literals(["accent", "neutral"])),
})
export type AuthScreenProps = typeof AuthScreenProps.Type

/** The words the screen shows for an arrival, from `copy` or the defaults. */
export const authWords = (props: AuthScreenProps) => {
	const copy = props.copy ?? {}
	switch (props.arrival._tag) {
		case "Claim":
			return {
				title: copy.claim?.title ?? "Claim this workspace",
				lede: copy.claim?.lede ?? "You're setting up this workspace. The account you make now is its owner.",
			}
		case "Join":
			return {
				title: copy.join?.title ?? "Join this workspace",
				lede: copy.join?.lede ?? "You've been invited. Make your account to get in.",
			}
		case "SignIn":
			return {
				title: copy.signIn?.title ?? "Log in",
				lede: props.claimed
					? (copy.signIn?.lede ?? "Sign in to continue.")
					: (copy.signIn?.unclaimed ?? "This workspace has no owner yet. Whoever deployed it has a claim link."),
			}
	}
}

const styles = stylex.create({
	screen: { display: "flex", height: "100%", alignItems: "center", justifyContent: "center", backgroundColor: color.app },
	form: { display: "flex", width: 320, maxWidth: "calc(100% - 32px)", flexDirection: "column", gap: space.xl },
	intro: { display: "flex", flexDirection: "column", gap: space.xs },
	title: { margin: 0, fontSize: font.xl, fontWeight: 600, color: color.fg, letterSpacing: "-0.01em" },
	lede: { margin: 0, fontSize: font.base, color: color.muted, lineHeight: 1.5 },
	full: { width: "100%" },
})

const noInvitation = { id: "", code: Redacted.make("") }

/**
 * K-AUTH: sign in, or make an account from the owner's claim link or an invitation. One form with
 * real inputs (autocomplete, constraint validation). The password is a plain string in the Model so
 * the screen hydrates, cleared by `restore` so it never reaches history; it is Redacted in messages
 * and Command args, so the message log never shows it. An
 * invitation link is read first: an expired one says so, and one sent to an email fills it in.
 * Agents get no contract here: they never type credentials.
 */
export const AuthScreenNoDeps = Html.component({
	name: "AuthScreen",
	props: AuthScreenProps,
	model: Schema.Struct({
		email: Schema.NullOr(Schema.String),
		name: Schema.String,
		password: Schema.String,
		error: Schema.NullOr(Schema.String),
	}),
	message: AuthMessage,
	restore: (model) => ({ ...model, password: "" }),
	queries: {
		invitation: {
			query: Invitation,
			args: ({ props }) =>
				props.arrival._tag === "Join" ? { id: props.arrival.id, code: props.arrival.code } : noInvitation,
		},
	},
}).make({
	// email is null until the person types, so an invitation's email can fill it in
	init: () => ({ email: null, name: "", password: "", error: null }),
	update: {
		ChangedEmail: ($, { email }) => $.evolve({ email, error: null }),
		ChangedName: ($, { name }) => $.evolve({ name, error: null }),
		ChangedPassword: ($, { password }) => $.evolve({ password: Redacted.value(password), error: null }),
		SubmittedForm: ($) =>
			$.run(
				Authenticate.make({
					arrival: $.props.arrival,
					email: $.model.email ?? invitedEmail($.queries.invitation) ?? "",
					name: $.model.name,
					password: Redacted.make($.model.password),
				}),
			),
		SucceededAuth: ($) => $.evolve({ error: null }),
		FailedAuth: ($, { reason }) => $.evolve({ error: reason }),
	},
	view: (h, model) => {
		const props = h.props
		const signingUp = props.arrival._tag !== "SignIn"
		const { title, lede } = authWords(props)
		const preview = props.arrival._tag === "Join" ? Option.getOrNull(AsyncResult.value(h.queries.invitation)) : null
		const expired = preview !== null && !preview.valid
		const email = model.email ?? invitedEmail(h.queries.invitation) ?? ""
		const busy = h.isRunning(Authenticate)
		return h.main.attrs(sx(styles.screen)).children(
			h.form
				.attrs({ "aria-label": title, ...sx(styles.form) })
				.on("submit", AuthMessage.SubmittedForm())
				.children(
					h.div
						.attrs(sx(styles.intro))
						.children(
							h.h1.attrs(sx(styles.title)).children(title),
							h.p
								.attrs(sx(styles.lede))
								.children(
									expired ? "This invitation link has expired or was already used. Ask for a new one." : lede,
								),
						),
					signingUp &&
						Field(h, {
							label: "Name",
							children: [
								h.input
									.attrs({ name: "name", autocomplete: "name", required: "", ...sx(field.input) })
									.value(model.name)
									.on("input", ({ value }) => AuthMessage.ChangedName({ name: value })),
							],
						}),
					Field(h, {
						label: "Email",
						children: [
							h.input
								.attrs({
									type: "email",
									name: "email",
									autocomplete: "email",
									placeholder: props.copy?.emailPlaceholder ?? "you@company.com",
									required: "",
									...sx(field.input),
								})
								.value(email)
								.on("input", ({ value }) => AuthMessage.ChangedEmail({ email: value })),
						],
					}),
					Field(h, {
						label: "Password",
						children: [
							h.input
								.attrs({
									type: "password",
									name: "password",
									autocomplete: signingUp ? "new-password" : "current-password",
									required: "",
									minlength: "8",
									...sx(field.input),
								})
								.value(model.password)
								.on("input", ({ value }) => AuthMessage.ChangedPassword({ password: Redacted.make(value) })),
						],
					}),
					model.error !== null && h.p.attrs({ role: "alert", ...sx(field.error) }).children(model.error),
					h.button
						.attrs({
							type: "submit",
							...sx(
								...buttonStyle({
									tone: props.tone === "neutral" ? "neutral" : "primary",
									emphasis: "solid",
									style: styles.full,
								}),
							),
						})
						.disabled(busy || expired)
						.children(busy ? "…" : signingUp ? "Create account" : "Continue"),
				),
		)
	},
})

const invitedEmail = (result: AsyncResult.AsyncResult<InvitationPreview, unknown>) => {
	const preview = Option.getOrNull(AsyncResult.value(result))
	return preview !== null && preview.valid ? preview.email : null
}

export const AuthScreen = AuthScreenNoDeps.pipe(Component.provide([Authenticate.layer, Invitation.layer]))
