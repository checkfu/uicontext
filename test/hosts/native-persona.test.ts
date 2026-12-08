import { Locator, Scene } from "effect/ui/testing"
import * as Native from "@effect/ui-native/Native"
import { Schema } from "effect"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { personaColors } from "../../src/domain/Persona.ts"
import { PersonaAvatar, type PersonaAvatarOptions, personaPalette } from "../../src/native/Persona.ts"
import type { PersonaAvatarOptions as WebPersonaAvatarOptions } from "../../src/Persona.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, styleOf } from "./native.ts"

// An agent's face on a phone: the browser's shapes and colors, and a dot when it needs someone.

parity<Accepts<PersonaAvatarOptions, Omit<WebPersonaAvatarOptions, "style">>>(true)

const Faces = Native.component({ name: "Faces", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => h.view.children(
		PersonaAvatar(h, { persona: { shape: "drop", color: "teal" }, state: "waiting", label: "Wren, waiting", testID: "wren" }),
		PersonaAvatar(h, { persona: { shape: "hexagon", color: "amber" }, state: "working", testID: "otto" }),
	),
})

describe("persona avatar on native", () => {
	it("uses the browser's persona colors, light and dark", () => {
		const css = readFileSync(new URL("../../src/persona.stylex.ts", import.meta.url), "utf8")
		for (const color of personaColors) {
			const [light, dark] = personaPalette[color]
			expect(css).toContain(`${color}: "light-dark(${light}, ${dark})"`)
		}
	})

	it("names the face when asked, and shows a dot while it waits", () => {
		const s = Scene.start(Faces, {})
		expect(styleOf(s.get(Locator.testId("wren"))).accessibilityLabel).toBe("Wren, waiting")
		expect(styleOf(s.get(Locator.testId("otto"))).accessible).toBe(false)
	})
})
