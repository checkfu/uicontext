import { Command, Router, type RouterStack } from "effect/ui"

// What every app's root does with its router's stack, on any host: read the screen on top, and
// go to a route with nothing to hear back.

/** The route on top of a stack: the screen showing. */
export const topOf = <A>(stack: ReadonlyArray<RouterStack.Entry<A>>): A => stack[stack.length - 1]!.route

/** Pushes a route of `routes` with no message back: `const push = pushTo(AppRoute)`. */
export const pushTo =
	<U extends Router.Routes>(routes: U) =>
	(route: U["Type"]) =>
		Router.push(routes, route).pipe(Command.asNoop)
