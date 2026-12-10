import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { DEFAULTS_ADMIN_ONLY } from "../../src/templates/agent-studio/domain/Settings.ts"
import { Workspaces, WorkspacesFixture } from "../../src/templates/agent-studio/services/Workspaces.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { ssr, textOf } from "../kit-harness.ts"
import { SettingsPage } from "../../src/templates/agent-studio/pages/settings/SettingsPage.ts"

// Where a new workspace starts, as the sample runner keeps it: yours, each repository's (owners and
// admins only), refused when the model doesn't take the effort or has no fast mode.

const run = <A, E>(effect: Effect.Effect<A, E, Workspaces>) =>
	Effect.runPromise(Effect.scoped(effect.pipe(Effect.provide(Workspaces.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(WorkspacesFixture, "sample"))))))))
const reasonOf = (error: { readonly _tag: string }) => ("reason" in error ? error.reason : error._tag)

describe("agent studio: default agent", () => {
	it("saves your default and an admin's repository default, refuses a member and a choice the model can't take", () =>
		run(Effect.gen(function* () {
			const ws = yield* Workspaces
			expect((yield* ws.settings!).defaults).toEqual([expect.objectContaining({ scope: "repo", repo: "fieldwork/api", model: "quill-4-deep", effort: "high" })])
			const deep = { harness: "studio", model: "quill-4-deep", effort: "max", fast: false } as const
			// on the API's repository you're a member
			expect(reasonOf(yield* Effect.flip(ws.saveDefaultAgent!({ scope: "repo", repo: "fieldwork/api", choice: deep })))).toBe(DEFAULTS_ADMIN_ONLY)
			expect(reasonOf(yield* Effect.flip(ws.saveDefaultAgent!({ scope: "person", choice: { ...deep, model: "quill-4" } })))).toBe("This model doesn't take max effort.")
			expect(reasonOf(yield* Effect.flip(ws.saveDefaultAgent!({ scope: "person", choice: { ...deep, fast: true } })))).toBe("This model has no fast mode.")
			yield* ws.saveDefaultAgent!({ scope: "repo", repo: "fieldwork/web", choice: { harness: "studio", model: "quill-4", effort: "low", fast: true } })
			const saved = yield* ws.saveDefaultAgent!({ scope: "person", choice: deep })
			expect(saved.defaults?.map((d) => `${d.scope}:${d.repo ?? ""}:${d.model}:${d.effort}`).sort()).toEqual(["person::quill-4-deep:max", "repo:fieldwork/api:quill-4-deep:high", "repo:fieldwork/web:quill-4:low"])
			const cleared = yield* ws.saveDefaultAgent!({ scope: "person", choice: null })
			expect(cleared.defaults?.some((d) => d.scope === "person")).toBe(false)
		})))

	it("keeps fast mode on a new workspace only when its model has one", () =>
		run(Effect.gen(function* () {
			const ws = yield* Workspaces
			const fast = yield* ws.create({ repo: "fieldwork/web", base: "main", task: "Tidy the header", model: "quill-4", effort: "low", fast: true, mode: "code" })
			const slow = yield* ws.create({ repo: "fieldwork/web", base: "main", task: "Tidy the footer", model: "ember-pro", effort: "default", fast: true, mode: "code" })
			expect([fast.fast, slow.fast]).toEqual([true, undefined])
		})))

	it("draws where a new workspace starts in settings, the API's as its admins set it", async () => {
		const page = textOf(await ssr(SettingsPage as never, { sidebarId: "sidebar" } as never))
		expect(page).toContain("Where a new workspace starts")
		expect(page).toContain("Terminal agent · Quill 4 Deep · High effort")
		expect(page).toContain("Set by its owners and admins")
	})
})
