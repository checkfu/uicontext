import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { formatCount } from "../src/domain/Format.ts"

// Counts go through `formatCount`, which picks the noun with `Intl.PluralRules` and formats the number
// with `Intl.NumberFormat`. A hand-built plural reads "1284 members" and is wrong in every language
// whose plural rules aren't English's. This scans the kit and the finished templates for one.

const root = join(import.meta.dirname, "..")
const scanned = [
	"src", "src/chat", "src/agent", "src/charts", "src/forms", "src/upload", "src/dates", "src/schedule",
	...["ai-chat", "work", "agent-studio", "saas-dashboard", "scheduling", "email", "doc-workspace", "crm", "analytics", "storefront", "issue-tracker", "team-chat", "shared"]
		.map((dir) => `src/templates/${dir}`),
]

const filesIn = (dir: string, deep: boolean): ReadonlyArray<string> =>
	readdirSync(join(root, dir)).flatMap((name) => {
		const path = `${dir}/${name}`
		if (statSync(join(root, path)).isDirectory()) return deep ? filesIn(path, true) : []
		return name.endsWith(".ts") ? [path] : []
	})

const handBuilt = [
	// `${n} ${n === 1 ? "member" : "members"}`
	/\$\{([\w.]+)\} \$\{\1 === 1 \? "[^"]*" : "[^"]*"\}/u,
	// `${n} member${n === 1 ? "" : "s"}`
	/\$\{([\w.]+)\} \w+\$\{\1 === 1 \? "" : "s"\}/u,
]

describe("counts", () => {
	it("agree with their number through Intl, never a hand-built plural", () => {
		const found = scanned.flatMap((dir) => filesIn(dir, dir !== "src")).flatMap((file) =>
			readFileSync(join(root, file), "utf8").split("\n").flatMap((line, index) =>
				handBuilt.some((pattern) => pattern.test(line)) ? [`${file}:${index + 1}`] : []))
		expect(found).toEqual([])
	})

	it("read naturally at 0, 1 and 1,284", () => {
		expect([0, 1, 1284].map((n) => formatCount(n, "member"))).toEqual(["0 members", "1 member", "1,284 members"])
		expect(formatCount(1, "reply", "replies")).toBe("1 reply")
	})
})
