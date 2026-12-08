import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { AppearanceEvents, type AppearanceProps } from "../src/Appearance.core.ts"
import { Appearance as WebAppearance, appearanceAttrs } from "../src/Appearance.ts"
import { defaultPersonal, resolveAppearance } from "../src/domain/Appearance.ts"
import { Appearance } from "../src/native/Appearance.ts"
import { ssr, textOf } from "./kit-harness.ts"
import { run, styleOf } from "./hosts/native.ts"

// Appearance: the workspace's look as requests, locked for those who can't change it, and each
// person's own picks over it.

const press = { x: 0, y: 0 }
const base: AppearanceProps = { workspace: { theme: "paper", scheme: "system", density: "comfortable" }, personal: defaultPersonal }

describe("appearance", () => {
	it("a person's picks win over the workspace's", () => {
		expect(resolveAppearance(base.workspace, { scheme: "dark", density: "workspace" })).toEqual({ theme: "paper", scheme: "dark", density: "comfortable" })
		expect(resolveAppearance({ ...base.workspace, density: "compact" })).toEqual({ theme: "paper", scheme: "system", density: "compact" })
	})

	it("the browser lists every theme as a radio, picked one checked, and says who sees it", async () => {
		const text = await ssr(WebAppearance, base)
		expect(text).toContain('aria-label="Theme"')
		expect(text.match(/role="radio"/g)?.length).toBeGreaterThanOrEqual(9)
		expect(textOf(text)).toContain("Everyone sees this unless they pick their own.")
		expect(textOf(text)).toContain("On this device")
		expect(appearanceAttrs({ theme: "midnight", scheme: "dark", density: "compact" }).class).toBeTruthy()
	})

	it("a phone asks for a theme, and not again for the one already picked", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Appearance, base)
			yield* play.fire(Locator.testId("appearance-theme-paper"), "press", press)
			yield* play.fire(Locator.testId("appearance-theme-midnight"), "press", press)
			expect(play.root.emitted).toEqual([AppearanceEvents.RequestedWorkspace({ appearance: { ...base.workspace, theme: "midnight" } })])
		})))

	it("read-only: says why, and its themes are disabled", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Appearance, { ...base, readOnly: "Only owners and admins can change this." })
			yield* play.expect(Locator.text("Only owners and admins can change this.")).toExist()
			expect(styleOf(play.root.get(Locator.testId("appearance-theme-midnight"))).accessibilityState).toEqual({ checked: false, disabled: true })
		})))
})
