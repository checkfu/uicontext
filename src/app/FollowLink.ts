import { Effect, Schema } from "effect"
import { Command, Router } from "effect/ui"

// The two moves a page makes that the Router's own Commands don't name: following an address the way
// a click on a link to it would, and going back from a page. `createApp` provides both next to the
// Router, so a page issues them without a Layer of its own. A native app provides their Layers
// beside its Router, as it does `SwitchTab.layer`.
//
//   // a record drawn as a link opens where its link goes
//   RequestedOpen: ($, { href }) => $.run(FollowLink.make({ href }).pipe(Command.asNoop))
//   // Escape on a record's page goes back to the list it was opened from
//   PressedEscape: ($, { href }) => $.run(BackOr.make({ href }).pipe(Command.asNoop))

/** Follows `href` as a click on a link to it would: a page of this app moves inside it, anything else is a full page load. */
export class FollowLink extends Command.Service<FollowLink>()("uicontext/FollowLink", {
	args: { href: Schema.String },
	success: Router.Outcome,
}) {
	static readonly layer = this.toLayer(
		Effect.map(Router.Router, (router) => ({ href }: { readonly href: string }) => router.navigate(href)),
	)
}

/**
 * Goes back one entry when the history has one before this page, as the back button would. A page
 * opened from its address has nothing before it, so it follows `href` instead: going back never
 * leaves the app.
 */
export class BackOr extends Command.Service<BackOr>()("uicontext/BackOr", {
	args: { href: Schema.String },
	success: Router.Outcome,
}) {
	static readonly layer = this.toLayer(
		Effect.map(Router.Router, (router) => ({ href }: { readonly href: string }) =>
			router.location().index > 0 ? router.back : router.navigate(href),
		),
	)
}
