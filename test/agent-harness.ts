import { TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"

// Shared by the kit's agent tests: mount a host component on TestHost with a live agent registry,
// and drive it through the page's real tools, as agent.test.ts does. It needs the agent pieces, so
// it stays apart from kit-harness.ts, which ships to apps on its own.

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
