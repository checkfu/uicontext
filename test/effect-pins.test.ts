import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { hostPackages, pinFiles, readHostPins, readPins, rewritePins } from "../scripts/update-effect.ts"

// A partial bump leaves installs, docs and the consumer checks on different builds. Every pin agrees.

const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" })
	.split("\n")
	.filter((file) => file && file !== "bun.lock" && file !== "registry.json" && file !== "test/effect-pins.test.ts" && !file.startsWith("www/src/generated/"))
	.filter((file) => /\.(json|md|ts|ya?ml)$/u.test(file))

describe("Effect pins", () => {
	const pins = tracked.map((file) => ({ file, versions: readPins(readFileSync(file, "utf8")) }))
	const pinned = pins.filter((entry) => entry.versions.length > 0)

	it("are all listed for the update script", () => {
		expect(pinned.map((entry) => entry.file).toSorted()).toEqual([...pinFiles].toSorted())
	})

	it("name one effect version", () => {
		expect(new Set(pinned.flatMap((entry) => entry.versions)).size).toBe(1)
	})

	it("leave no preview package behind", () => {
		for (const file of tracked) expect(readFileSync(file, "utf8"), file).not.toMatch(/@effect[/]ui(?:-kit)?(?![-\w])|pkg\.pr\.new/u)
	})

	it("rewrite in place and stay put when run again", () => {
		const text = `"effect": "4.1.0"`
		const once = rewritePins(text, "4.2.0")
		expect(readPins(once)).toEqual(["4.2.0"])
		expect(rewritePins(once, "4.2.0")).toBe(once)
	})

	it("move the Effect UI host packages with effect", () => {
		const manifest = JSON.parse(readFileSync("package.json", "utf8")) as { dependencies: Record<string, string>; devDependencies: Record<string, string> }
		for (const name of hostPackages) expect(manifest.dependencies[name] ?? manifest.devDependencies[name], name).toBe(manifest.dependencies["effect"])
	})

	it("rewrite effect and host pins together", () => {
		const text = `"effect": "4.1.0", "@effect/ui-native": "4.1.0"`
		const once = rewritePins(text, "4.2.0")
		expect([...readPins(once), ...readHostPins(once)]).toEqual(["4.2.0", "4.2.0"])
		expect(rewritePins(once, "4.2.0")).toBe(once)
	})
})
