import { Command, Component, Router, UiSchema } from "effect/ui"
import * as Native from "@effect/ui-native/Native"
import { Layer, Schema } from "effect"
import { Invitation } from "../../../../domain/Auth.ts"
import { EmailSignIn, emailSignInLayer, sampleAuth } from "../../../../native/EmailSignIn.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { IssueTrackerRoute } from "../../routes.ts"

// Signing in, or joining by an invitation's link, over a sample backend: any address, then 123456.
// Swap `sampleAuth()` for the app's `Auth`. Once in, the issues open.

const Flow = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(sampleAuth()))))

const Message = UiSchema.TaggedEnum({ SignedIn: {} })

const styles = themed((t) => ({ root: { flex: 1, justifyContent: "center", padding: t.space.xl } } as const))

export const SignInScreen = Native.component({
	name: "TrackerSignIn",
	props: Schema.Struct({ signedOut: Schema.optional(Schema.Boolean), invitation: Schema.optional(Invitation) }),
	model: Schema.Struct({}),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: { SignedIn: ($) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issues()).pipe(Command.asNoop)) },
	view: (h) =>
		h.view.style(styles(themeOf(h)).root).children(
			Flow(h, {
				key: "flow",
				props: { app: "Northstar", ...(h.props.signedOut === true ? { signedOut: true } : {}), ...(h.props.invitation === undefined ? {} : { invitation: h.props.invitation }) },
				onEmit: { SignedIn: () => Message.SignedIn() },
			}),
		),
})
