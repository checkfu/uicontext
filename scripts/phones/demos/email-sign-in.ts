import { Component } from "effect/ui"
import { Layer } from "effect"
import { EmailSignIn, emailSignInLayer, sampleAuth } from "../../../src/native/EmailSignIn.ts"
import { padded } from "../demo.ts"

const PreviewSignIn = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(sampleAuth()))))

export default padded((h) => PreviewSignIn(h, { key: "sign-in", props: { app: "Northstar", invitation: { workspace: "Northstar", inviter: "Ana Lima", role: "Member", token: "sample" } } }))
