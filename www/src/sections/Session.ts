import { Component } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import { AuthScreen, arrivalOf } from "../../../src/kit/Session.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius, space } from "../../../src/tokens.stylex.ts"
import { Section } from "../Section.ts"

// K-AUTH: the three ways in, on a pretend server. Signing in is refused (nothing signs in here), the
// claim link makes the owner, and the invitation was sent to an email, which fills the form.

interface Answer {
	readonly status: number
	readonly body: unknown
}

const answer = (url: URL): Answer => {
	if (url.pathname === "/api/auth/invitation") return { status: 200, body: { valid: true, email: "bo@example.com", role: "member" } }
	if (url.pathname === "/api/auth/sign-in") return { status: 401, body: { error: "This is the gallery: nothing signs in here." } }
	return { status: 409, body: { error: "This is the gallery: no accounts are made here." } }
}

const Pretend = Layer.succeed(
	HttpClient.HttpClient,
	HttpClient.make((request, url) =>
		Effect.sleep("300 millis").pipe(
			Effect.as(
				HttpClientResponse.fromWeb(
					request,
					new Response(JSON.stringify(answer(url).body), {
						status: answer(url).status,
						headers: { "content-type": "application/json" },
					}),
				),
			),
		),
	),
)

const styles = stylex.create({
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: space.xl },
	frame: {
		height: 440,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
	},
})

const SessionSectionNoDeps = Html.component({
	name: "SessionSection",
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		Section(h, {
			title: "Sign in, claim and join",
			kit: "K-AUTH",
			note: "On packages/identity's routes. Real inputs with autocomplete and constraint validation; the password is Redacted in messages and commands, and never saved to history. An invitation is read first: its email fills the form, and an expired one says so. Agents get no contract here.",
			children: [
				h.div.attrs(sx(styles.grid)).children(
					h.div
						.attrs(sx(styles.frame))
						.children(AuthScreen(h, { key: "in", props: { arrival: { _tag: "SignIn" }, claimed: true } })),
					h.div.attrs(sx(styles.frame)).children(
						AuthScreen(h, {
							key: "claim",
							props: {
								arrival: arrivalOf({ claim: "demo" }),
								claimed: false,
								copy: { claim: { title: "Set up your team" } },
							},
						}),
					),
					h.div
						.attrs(sx(styles.frame))
						.children(
							AuthScreen(h, {
								key: "join",
								props: { arrival: arrivalOf({ join: { id: "demo", code: "demo" } }), claimed: true, tone: "neutral" },
							}),
						),
				),
			],
		}),
})

export const SessionSection = SessionSectionNoDeps.pipe(Component.provide(Pretend))

/** What agents may do in this section: nothing (credentials are a person's). */
