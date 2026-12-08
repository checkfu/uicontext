import { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Layer } from "effect"
import { EmailSignIn, emailSignInLayer, sampleAuth } from "../../../../src/EmailSignIn.ts"

const SampleSignIn = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(sampleAuth()))))

// right after a sign-out, with the last email used here
export const SignedOut = <M>(h: Html.H<M>) => SampleSignIn(h, { key: "signed-out", props: { app: "Northstar", signedOut: true, email: "ana@northstar.dev" } })

export const example = { title: "Signed out", order: 3 }
