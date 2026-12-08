import { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Layer } from "effect"
import { EmailSignIn, emailSignInLayer, sampleAuth } from "../../../../src/EmailSignIn.ts"

const SampleSignIn = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(sampleAuth()))))

// the app looked up the invitation from its link; the email field starts with its address
export const JoinByInvitation = <M>(h: Html.H<M>) =>
	SampleSignIn(h, {
		key: "join",
		props: { app: "Northstar", invitation: { workspace: "Northstar", inviter: "Ana Lima", role: "Member", email: "bo@northstar.dev", token: "inv-7f3k" } },
	})

export const example = { title: "Join by invitation", order: 2 }
