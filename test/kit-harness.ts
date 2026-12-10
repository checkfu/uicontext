import { Html, HtmlServer } from "effect/ui/html"
import { TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"

// Shared by the kit's tests: render to server HTML, mount a host component on TestHost with a live
// agent registry, and drive it through the page's real tools, as agent.test.ts does.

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

export const withAgent = <P>(
	component: any,
	props: P,
	options: { readonly allow: ReadonlyArray<string>; readonly confirm?: boolean },
) =>
	Effect.gen(function* () {
		const registry = Agent.makeRegistry()
		const tools = makeTools({
			registry,
			allow: { actions: options.allow },
			policy: {
				decide: (step) => Effect.succeed(options.confirm === true || !step.consequential ? "allow" : "refuse"),
			},
		})
		const tool = (name: string) => (input: any) =>
			Effect.promise(() =>
				tools.find((t) => t.name === name)!.execute(input, new AbortController().signal),
			) as Effect.Effect<any>
		const mount = TestHost.mount as (
			component: any,
			props: unknown,
		) => Effect.Effect<any, never, TestHost.TestHost | Scope.Scope>
		const root = yield* mount(component, props).pipe(Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)))
		yield* TestHost.settle
		const snapshot = (id: string) =>
			tool("page_snapshot")({}).pipe(Effect.map((r: any) => r.components.find((c: any) => c.id === id) as any))
		const act = (steps: ReadonlyArray<any>) => tool("page_act")({ steps })
		return { registry, root, tool, snapshot, act }
	})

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

/** Mounts a page on TestHost with a live agent registry and every action allowed. */
export const agentPage = (page: any, props: any, actions: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const registry = Agent.makeRegistry()
		const activity: Array<unknown> = []
		const tools = makeTools({
			registry,
			allow: { actions },
			policy: { decide: () => Effect.succeed("allow") },
			onActivity: (a) => activity.push(a),
		})
		const call = (name: string) => (input: any) =>
			Effect.promise(() =>
				tools.find((t) => t.name === name)!.execute(input, new AbortController().signal),
			) as Effect.Effect<any>
		const root = yield* (
			TestHost.mount(page, props) as Effect.Effect<
				TestHost.TestRoot<any, any, any, any>,
				never,
				TestHost.TestHost | Scope.Scope
			>
		).pipe(Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)))
		yield* TestHost.settle
		return {
			root,
			registry,
			activity,
			snapshot: () => call("page_snapshot")({}),
			query: (id: string) => call("page_query")({ id }),
			act: (...steps: ReadonlyArray<unknown>) => call("page_act")({ steps }),
		}
	})
