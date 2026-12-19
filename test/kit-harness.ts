import { Html, HtmlServer } from "effect/ui/html"
import { TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"

// Shared by the kit's tests: render to server HTML, and mount a host component on TestHost. It
// imports no agent piece, so it ships to an app on its own, beside the tests that
// registry/app-setup/uicontext-tests.ts copies there; the agent helpers are in agent-harness.ts.

// Ref Commands (focus, select) need an HTML host; on TestHost they find no element and do nothing.
const NoElements = Layer.succeed(Html.Host, {
	focus: () => {},
	blur: () => {},
	scrollIntoView: () => {},
	measure: () => ({ x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0 }),
	select: () => {},
	requestSubmit: () => false,
	showPicker: () => false,
})

export const run = <A, E>(effect: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(Layer.merge(TestHost.layer(), NoElements))))

/** The server-rendered HTML of a component, before any script runs; a `budget` of 0 renders before lazy code or slow data arrives. */
export const ssr = (component: any, props: any, options?: { readonly budget?: number }) =>
	Effect.runPromise(HtmlServer.renderToHtml(component, props, options)).then((r) => r.html)

/** The visible text of some HTML, roughly: tags dropped, whitespace collapsed. */
export const textOf = (html: string) =>
	html
		.replaceAll(/<[^>]+>/g, " ")
		.replaceAll("&amp;", "&")
		.replaceAll("&#39;", "'")
		.replaceAll("&quot;", '"')
		.replaceAll(/\s+/g, " ")
		.trim()

/** The server-rendered HTML of a stateless view. */
export const serverHtml = (view: (h: Html.H<never>) => any) => {
	const Host = Html.component({ name: "Host", model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => h.div.children(view(h as Html.H<never>) as any),
	})
	return ssr(Host, {})
}
