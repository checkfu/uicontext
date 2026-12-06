import { Effect, Layer, Schedule } from "effect"
import { type AgentEntry, AgentError, AgentRegistry, type Json, makeRegistry } from "../agent/Agent.ts"

// Agents: drive an app in tests through the controls its pieces describe for agents. Each kit
// piece with an agent contract (a Picker, a Board, a Search List, an Inbox) says what it shows and
// what can be done to it; a test reads and acts through the same contract, so it runs the piece's
// own checks and `update` without knowing its markup. It works in a browser and on `TestHost`.
//
//   const agents = testAgents()
//   mount(App, props, { layer: agents.layer })                  // or TestHost.mount, provided agents.layer
//   const status = agents.piece("issue-ENG-12-status")
//   yield* status.act("PickedOption", { value: "done" })
//   expect(yield* status.snapshot()).toMatchObject({ value: "done" })
//
// Consequential actions run without asking: the test is the person who'd confirm them.

/** One mounted piece, by its contract id. Every read waits for the piece to mount. */
export interface TestPiece {
	readonly id: string
	/** the component's name: "Picker" */
	readonly component: Effect.Effect<string, AgentError>
	readonly label: Effect.Effect<string, AgentError>
	/** what it shows, as its contract describes it: a picker's value and label */
	readonly snapshot: Effect.Effect<Json, AgentError>
	/** the choices inside it, such as a picker's options */
	readonly choices: Effect.Effect<ReadonlyArray<{ readonly value: string; readonly label: string }>, AgentError>
	/** the actions it offers now, by name */
	readonly actions: Effect.Effect<ReadonlyArray<string>, AgentError>
	/** runs one action with its input, through the piece's checks; the snapshot after */
	readonly act: (action: string, input?: Record<string, unknown>) => Effect.Effect<Json, AgentError>
}

export interface TestAgents {
	/** provide it to the app: `mount(App, props, { layer })`, or around `TestHost.mount` */
	readonly layer: Layer.Layer<never>
	readonly registry: ReturnType<typeof makeRegistry>
	/** the pieces mounted now: id, component and label */
	readonly list: () => ReadonlyArray<{ readonly id: string; readonly component: string; readonly label: string }>
	readonly piece: (id: string) => TestPiece
	/** the first mounted piece of a component, by label if given: find("Picker", "Status") */
	readonly find: (component: string, label?: string) => TestPiece
}

const missing = (id: string, known: ReadonlyArray<string>) =>
	new AgentError({ reason: "unknown-component", message: `Nothing on the page has the id ${id}. Mounted: ${known.join(", ") || "none"}.` })

/** A registry for one test, and pieces read and worked through it. */
export const testAgents = (options: { readonly timeout?: number } = {}): TestAgents => {
	const registry = makeRegistry()
	const tries = Math.ceil((options.timeout ?? 5000) / 25)
	const waitFor = (find: () => AgentEntry | undefined, id: string) =>
		Effect.suspend(() => {
			const entry = find()
			return entry === undefined ? Effect.fail(missing(id, registry.list().map((e) => e.id))) : Effect.succeed(entry)
		}).pipe(Effect.retry({ schedule: Schedule.spaced("25 millis"), times: tries }))
	const pieceOf = (id: string, find: () => AgentEntry | undefined): TestPiece => {
		const entry = waitFor(find, id)
		return {
			id,
			component: Effect.map(entry, (e) => e.component),
			label: Effect.map(entry, (e) => e.label()),
			snapshot: Effect.map(entry, (e) => e.snapshot()),
			choices: Effect.map(entry, (e) => e.choices() ?? []),
			actions: Effect.map(entry, (e) => e.actions().map((a) => a.name)),
			act: (action, input = {}) =>
				Effect.flatMap(entry, (e) => e.act(action, input, e.target(action))).pipe(Effect.map((result) => result.after)),
		}
	}
	return {
		layer: Layer.succeed(AgentRegistry, registry),
		registry,
		list: () => registry.list().map((e) => ({ id: e.id, component: e.component, label: e.label() })),
		piece: (id) => pieceOf(id, () => registry.get(id)),
		find: (component, label) =>
			pieceOf(`${component}${label === undefined ? "" : ` "${label}"`}`, () => registry.list().find((e) => e.component === component && (label === undefined || e.label() === label))),
	}
}
