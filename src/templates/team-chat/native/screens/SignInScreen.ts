import { Command, Component, Router, UiSchema } from "effect/ui"
import * as Native from "@effect/ui-native/Native"
import { Layer, Schema } from "effect"
import { Invitation } from "../../../../domain/Auth.ts"
import { EmailSignIn, emailSignInLayer, sampleAuth } from "../../../../native/EmailSignIn.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { TeamChatRoute } from "../../routes.ts"

// Signing in, or joining by an invitation's link, over a sample backend: any address, then 123456.
// Swap `sampleAuth()` for the app's `Auth`. Once in, Home opens.

const Flow = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(sampleAuth()))))

const Message = UiSchema.TaggedEnum({ SignedIn: {} })

const styles = themed((t) => ({ root: { flex: 1, justifyContent: "center", padding: t.space.xl, backgroundColor: t.color.app } } as const))

export const SignInScreen = Native.component({
	name: "ChatSignIn",
	props: Schema.Struct({ app: Schema.String, signedOut: Schema.optional(Schema.Boolean), invitation: Schema.optional(Invitation) }),
	model: Schema.Struct({}),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: { SignedIn: ($) => $.run(Router.replace(TeamChatRoute, TeamChatRoute.Home()).pipe(Command.asNoop)) },
	view: (h) =>
		h.view.style(styles(themeOf(h)).root).prop("testID", "sign-in").children(
			Flow(h, {
				key: "flow",
				props: { app: h.props.app, ...(h.props.signedOut === true ? { signedOut: true } : {}), ...(h.props.invitation === undefined ? {} : { invitation: h.props.invitation }) },
				onEmit: { SignedIn: () => Message.SignedIn() },
			}),
		),
})
