import { Command, Router, type RouterStack } from "effect/ui"
import { Effect, Predicate, Schema } from "effect"

// What every app's root does with its router's stack, on any host: read the screen on top, and
// go to a route with nothing to hear back.

/** The route on top of a stack: the screen showing. */
export const topOf = <A>(stack: ReadonlyArray<RouterStack.Entry<A>>): A => stack[stack.length - 1]!.route

/** Pushes a route of `routes` with no message back: `const push = pushTo(AppRoute)`. */
export const pushTo =
	<U extends Router.Routes>(routes: U) =>
	(route: U["Type"]) =>
		Router.push(routes, route).pipe(Command.asNoop)

const RouteValue = Schema.declare((u: unknown): u is { readonly _tag: string } => Predicate.hasProperty(u, "_tag") && typeof u._tag === "string")

/**
 * The Command behind `switchTab`: back to the stack's first screen, then the tab's place in its
 * stead. Add `SwitchTab.layer` to the app's services.
 */
export class SwitchTab extends Command.Service<SwitchTab>()("uicontext/SwitchTab", {
	args: { route: RouteValue },
	success: Router.Outcome,
}) {
	static readonly layer = this.toLayer(
		Effect.map(Router.Router, (router) => ({ route }: { readonly route: { readonly _tag: string } }) =>
			Effect.gen(function* () {
				// each Back pops one pushed screen; a blocked one (unsaved work) stops the walk there
				while (router.location().index > 0) {
					if ((yield* router.back) !== "navigated") return "blocked" as const
				}
				return yield* router.replace(route)
			})),
	)
}

/**
 * Goes to a tab's place from any screen, as the system's tab bars do: the pushed screens close, and
 * the place takes the first screen's, so it starts fresh with no way back. From the first screen it
 * replaces it; on the tab's own place it does nothing.
 *
 *   PressedTab: ($, { href }) => $.run(switchTab(AppRoute, route).pipe(Command.asNoop))
 */
export const switchTab = <U extends Router.Routes>(_routes: U, route: U["Type"]) => SwitchTab.make({ route })
