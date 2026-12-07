import { TestDevice } from "@effect/ui-native/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"

// Finding native elements the way a screen reader does: by role and accessible name, as
// HtmlLocator.role does in the browser. A name is the element's accessibilityLabel, else its text.

const nameOf = (node: Locator.Node) => {
	const label = node.props?.accessibilityLabel
	return typeof label === "string" ? label : Locator.textOf(node)
}

export const role = (role: string, options: { readonly name?: string | RegExp } = {}): Locator.Locator =>
	Locator.make(`role=${role}${options.name === undefined ? "" : ` name=${String(options.name)}`}`, (root) =>
		Locator.elements(root).filter((node) => {
			if (node.props?.role !== role) return false
			const want = options.name
			if (want === undefined) return true
			const name = nameOf(node)
			return typeof want === "string" ? name === want : want.test(name)
		}),
	)

/** The style a native element is drawn with: its style props, merged. */
export const styleOf = (node: Locator.Node): Readonly<Record<string, unknown>> => node.props ?? {}

/**
 * Runs a Play journey on the test host. A component whose content may need something the types
 * can't see reads as needing `unknown`; the test host gives a journey all it needs. The device is
 * a phone's, for the pieces that measure or ask it something, such as a sheet above the keyboard.
 */
export const run = <A, E>(effect: Effect.Effect<A, E, unknown>): Promise<A> =>
	(effect as Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))), Effect.runPromise)
