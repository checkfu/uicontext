import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"

// "Try again" refetches whatever lists the `Reads` tag, so a query without it stays failed after a press.
test("every template query lists the tag Try again refetches", () => {
	const root = "src/templates"
	const missing = readdirSync(root, { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(".ts"))
		.flatMap((file) => readFileSync(join(root, file), "utf8").split(/(?=extends Query\.\w+Service<|extends Query\.Service<)/u).slice(1)
			.filter((query) => !/tags: \[Reads\b/u.test(query.slice(0, query.indexOf("}) {"))))
			.map((query) => `${file}: ${/<(\w+)>/u.exec(query)?.[1]}`))
	expect(missing).toEqual([])
})
