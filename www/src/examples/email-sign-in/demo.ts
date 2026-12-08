import { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Layer } from "effect"
import { EmailSignIn, emailSignInLayer, sampleAuth } from "../../../../src/EmailSignIn.ts"

// a pretend backend: the code is 123456, and an address ending in .link gets a link instead
const SampleSignIn = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(sampleAuth()))))

export const SignInDemo = <M>(h: Html.H<M>) => SampleSignIn(h, { key: "sign-in", props: { app: "Northstar" } })

export const example = { title: "Email Sign-In", description: "Try any email, then 123456. An address ending in .link gets a link." }
