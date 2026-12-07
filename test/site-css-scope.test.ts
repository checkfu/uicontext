import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

// The site's stylesheet is unlayered, so any of its rules beats a component's layered StyleX styles.
// A doc container rule that reaches its descendants by element (`.doc-section h3`) restyles the
// headings, paragraphs and links inside every component preview. These rules must stop at a
// direct child (`.doc-section > h2`) or name a site class.

const css = readFileSync(new URL("../www/src/base.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//gu, "")

const containers = ["doc-section", "doc-sections", "doc-page", "component-document", "example-stage-inner", "example-panel"]
const elements = "h[1-6]|p|a|code|ul|ol|li|span|div|button|input|svg|table|td|th|img|section|header"

const selectors = [...css.matchAll(/([^{}]+)\{/gu)].flatMap((match) => match[1]!.split(",").map((selector) => selector.trim()))

describe("site stylesheet", () => {
	it("never reaches into a component preview through a descendant element selector", () => {
		const leaks = selectors.filter((selector) =>
			containers.some((container) =>
				new RegExp(`\\.${container}(?![\\w-])[^\\s>+~]*\\s+(?:[^>\\s][^\\s]*\\s+)*(?:${elements})(?![\\w-])`, "u").test(selector)))
		expect(leaks).toEqual([])
	})
})
