import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"

// Left and Right swap in right-to-left text wherever they move through a sequence. A file that reads
// either arrow either turns it into reading order with `inlineKey` (or checks `isRtl`) from
// src/Direction.ts, or says why left means left there. A shared core that gets keys its host has already
// turned says which host does it.

const arrows = /["'`]Arrow(Left|Right)["'`]/
const aware = /\b(inlineKey|isRtl)\b/
const physical = /\/\/ physical arrows: \S/
const turned = /\/\/ reading-order arrows: \S/

const files = (readdirSync("src", { recursive: true, encoding: "utf8" }))
	.filter((file) => file.endsWith(".ts") && file !== "Direction.ts")
	.map((file) => join("src", file))

it("swaps Left and Right in right-to-left text, or says why it doesn't", () => {
	const unaware = files.filter((file) => {
		const text = readFileSync(file, "utf8")
		return arrows.test(text) && !aware.test(text) && !physical.test(text) && !turned.test(text)
	})
	expect(
		unaware,
		"These files compare ArrowLeft or ArrowRight with no direction. If the keys move through a sequence " +
			"(segments, slides, tabs, days, a list), read `direction` from src/Direction.ts and pass the key " +
			"through `inlineKey`. If left means left on screen (a chart's x axis, a 2D color area, crop handles, " +
			"canvas coordinates), add a comment `// physical arrows: <why>` beside the comparison. If a host turns the " +
			"key before a shared core sees it, add `// reading-order arrows: <which host>` there.",
	).toEqual([])
})
