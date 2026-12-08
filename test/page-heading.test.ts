import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"

// PageBar's last crumb is the page's h1. A screen that draws its own title (an h1, or Detail's or
// Settings' heading) beside it passes `heading: false`, so the page has one h1, not two.

const root = join(import.meta.dirname, "..")
const files = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })
	.filter((file) => file.endsWith(".ts") && !file.includes("native/") && !file.endsWith(".core.ts"))
	.map((file) => join("src", file))

it("leaves a screen one h1 when it draws its own title beside PageBar", () => {
	const doubled = files.filter((file) => {
		const source = readFileSync(join(root, file), "utf8")
		if (!source.includes("PageBar(h,")) return false
		const ownTitle = /h\.h1\b/u.test(source) || /from "[./]+(?:Detail|Settings)\.ts"/u.test(source)
		return ownTitle && !source.includes("heading: false")
	})
	expect(doubled).toEqual([])
})
