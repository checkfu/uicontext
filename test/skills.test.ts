import { HtmlServer } from "effect/ui/html"
import { Locator, Story, TestHost } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { SkillLibrary, SkillLibraryEvents, type SkillLibraryProps, skillMatches } from "../src/Skills.ts"
import { run } from "./kit-harness.ts"

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const props: SkillLibraryProps = {
	id: "lib",
	label: "Skills",
	skills: [
		{ id: "d", name: "Expenses", description: "Use for receipts.", draft: true },
		{ id: "t", name: "Triage", description: "Use for tickets.", published: true, unsynced: true, enabled: true },
		{ id: "r", name: "Deploy", description: "Before deploys.", enabled: true, readOnly: { tone: "neutral", text: "Change it by pull request." } },
	],
	scopes: [
		{ id: "me", label: "Personal" },
		{ id: "team", label: "Team" },
	],
	scope: "me",
	can: ["create", "edit", "delete", "publish", "sync", "enable", "default", "accept"],
	limit: { used: 3, max: 50 },
}

describe("SkillLibrary", () => {
	it("won't save without a description, then saves a new skill", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(SkillLibrary, props)
				s.send({ _tag: "ClickedNew" }).send({ _tag: "UpdatedDraft", name: "Standup" }).send({ _tag: "SubmittedDraft" })
				expect(s.model.editing?.tried).toBe(true)
				s.send({ _tag: "UpdatedDraft", description: "Use every morning." }).send({ _tag: "UpdatedDraft", body: "List blockers." })
				s.send({ _tag: "SubmittedDraft" }).emitted(
					SkillLibraryEvents.RequestedSave({ id: "lib", skill: null, name: "Standup", description: "Use every morning.", body: "List blockers." }),
				)
			}),
		))

	it("accepts drafts, syncs and publishes, switches, and leaves read-only skills alone", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(SkillLibrary, props)
				s.send({ _tag: "ClickedAccept", skill: "d" }).emitted(SkillLibraryEvents.RequestedAccept({ id: "lib", skill: "d" }))
				s.send({ _tag: "ClickedPublish", skill: "d", publish: true })
				s.send({ _tag: "ClickedSync", skill: "t" }).emitted(SkillLibraryEvents.RequestedSync({ id: "lib", skill: "t" }))
				s.send({ _tag: "ToggledEnabled", skill: "t", on: false }).emitted(
					SkillLibraryEvents.RequestedEnable({ id: "lib", skill: "t", on: false }),
				)
				s.send({ _tag: "ToggledEnabled", skill: "r", on: false }).send({ _tag: "ClickedEdit", skill: "r" })
				expect(s.model.editing).toBeNull()
				s.send({ _tag: "PickedScope", scope: "team" }).emitted(SkillLibraryEvents.RequestedScope({ id: "lib", scope: "team" }))
			}),
		))

	it("deletes after a confirmation, and stops creating at the limit", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(SkillLibrary, props)
				s.send({ _tag: "ClickedDelete", skill: "r" })
				expect(s.model.deleting).toBeNull()
				s.send({ _tag: "ClickedDelete", skill: "t" }).send({ _tag: "ConfirmedDelete" }).emitted(
					SkillLibraryEvents.RequestedDelete({ id: "lib", skill: "t" }),
				)
				const full = yield* Story.make(SkillLibrary, { ...props, limit: { used: 50, max: 50 } })
				full.send({ _tag: "ClickedNew" })
				expect(full.model.editing).toBeNull()
			}),
		))

	it("renders state badges, switches and the read-only reason", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(SkillLibrary, props)
				expect(html).toContain("Draft from the agent")
				expect(html).toContain("Changes not synced")
				expect(html).toContain('role="switch"')
				expect(html).toContain("Change it by pull request.")
				expect(html).toContain("3 of 50")
				expect(html).toContain('aria-label="Delete Triage"')
				expect(html).toContain("Agents stop using it. This can't be undone.")
				expect(html).not.toContain('aria-label="Delete Deploy"')
				// at the limit, why New is off shows in view and describes the button
				const atLimit = (yield* HtmlServer.renderToHtml(SkillLibrary, { ...props, limit: { used: 50, max: 50 } })).html
				expect(atLimit).toMatch(/<span id="([^"]+)"[^>]*>You've reached the limit of 50 /u)
				expect(atLimit).not.toContain("title=\"You've reached")
				const id = /<span id="([^"]+)"[^>]*>You've reached the limit/u.exec(atLimit)?.[1]
				expect(atLimit).toContain(`aria-describedby="${id}"`)
			}),
		))

	it("uses account removal copy while keeping the named confirmation and delete event", () =>
		run(
			Effect.gen(function* () {
				const plugin: SkillLibraryProps = {
					id: "plugins",
					label: "Plugins",
					noun: "plugin",
					skills: [{ id: "notes", name: "Notes", description: "Organize notes." }],
					can: ["delete"],
					deleteCopy: {
						label: "Remove",
						pendingLabel: "Removing…",
						description: "This removes the plugin from your account. You can add it again.",
					},
				}
				const root = yield* TestHost.mount(SkillLibrary, plugin)
				const row = Locator.attr("aria-label", "Remove Notes")
				const dialog = Locator.attr("role", "dialog")
				expect(Locator.textOf(root.get(row))).toBe("Remove")
				Locator.fire(root.get(row), "click", {})
				yield* TestHost.settle
				const confirmation = Locator.textOf(root.get(dialog))
				expect(confirmation).toContain("Remove “Notes”?")
				expect(confirmation).toContain("This removes the plugin from your account. You can add it again.")
				expect(confirmation).not.toContain("Agents stop using it.")
				expect(root.emitted).toEqual([])
				Locator.fire(root.get(Locator.inside(dialog, Locator.text("Cancel"))), "click", {})
				yield* TestHost.settle
				expect(root.emitted).toEqual([])
				Locator.fire(root.get(row), "click", {})
				yield* TestHost.settle
				Locator.fire(root.get(Locator.inside(dialog, Locator.text("Remove", { exact: true }))), "click", {})
				yield* TestHost.settle
				expect(root.emitted).toEqual([SkillLibraryEvents.RequestedDelete({ id: "plugins", skill: "notes" })])
				root.setProps({ ...plugin, outcome: { _tag: "Pending", request: "delete:notes" } })
				yield* TestHost.settle
				const pending = root.get(row)
				expect(Locator.textOf(pending)).toBe("Removing…")
				expect(pending.attrs?.["aria-busy"]).toBe("true")
			}),
		))

	it("searches by name, description or origin, and imports files only when allowed", () =>
		scoped(
			Effect.gen(function* () {
				expect(skillMatches(props.skills[1]!, "TICKETS")).toBe(true)
				expect(skillMatches(props.skills[1]!, "deploy")).toBe(false)
				expect(skillMatches(props.skills[1]!, "  ")).toBe(true)
				const file = new File(["---\nname: Bisect\n---\n"], "SKILL.md", { type: "text/markdown" })
				const s = yield* Story.make(SkillLibrary, props)
				s.send({ _tag: "UpdatedQuery", query: "triage" })
				expect(s.model.query).toBe("triage")
				// without "import" in `can`, a picked file asks for nothing
				s.send({ _tag: "PickedImport", files: [file] })
				expect(s.current.emitted).toEqual([])
				const allowed = yield* Story.make(SkillLibrary, { ...props, can: [...props.can, "import"] })
				allowed.send({ _tag: "PickedImport", files: [file] }).emitted(SkillLibraryEvents.RequestedImport({ id: "lib", files: [file] }))
				allowed.send({ _tag: "PickedImport", files: [] })
				expect(allowed.current.emitted).toEqual([])
			}),
		))
})
