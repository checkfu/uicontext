import { readFileSync, writeFileSync } from "node:fs"

// Moves every effect pin in the repo to the latest effect release, which includes Effect UI.
// Safe to run again: it rewrites to the same values.

/** Files that pin effect. registry.json is generated from package.json, so CI keeps it. */
export const pinFiles = [
	"package.json",
	"README.md",
	"www/src/guides.ts",
	"verification/registry-consumer/common/package.json",
	"verification/registry-consumer/fresh/package.json",
	"verification/registry-consumer/cases/app-bootstrap/package.json",
] as const

/** They release with effect, and each peers on it, so they move together. */
export const hostPackages = ["@effect/platform-node", "@effect/ui-devtools", "@effect/ui-native", "@effect/ui-opentui", "@effect/vitest"] as const

const versionPin = /("effect":\s*")(\d+\.\d+\.\d+[^"]*)(")/gu
const hostPin = /("@effect\/(?:platform-node|ui-(?:devtools|native|opentui)|vitest)":\s*")(\d+\.\d+\.\d+[^"]*)(")/gu

/** The effect versions a file pins. */
export const readPins = (text: string): ReadonlyArray<string> => [...text.matchAll(versionPin)].map((match) => match[2] ?? "")

/** The Effect UI host package versions a file pins. */
export const readHostPins = (text: string): ReadonlyArray<string> => [...text.matchAll(hostPin)].map((match) => match[2] ?? "")

/** The file with every pin moved to `version`. */
export const rewritePins = (text: string, version: string): string => text.replace(versionPin, `$1${version}$3`).replace(hostPin, `$1${version}$3`)

const latestEffect = async (): Promise<string> => {
	const response = await fetch("https://registry.npmjs.org/effect/latest")
	if (!response.ok) throw new Error(`npm answered ${response.status} for effect.`)
	const { version } = (await response.json()) as { version: string }
	return version
}

if (import.meta.main) {
	const version = await latestEffect()
	// check before writing, so a missing host release opens no half-moved PR
	for (const name of hostPackages) {
		const response = await fetch(`https://registry.npmjs.org/${name}/${version}`)
		if (!response.ok) throw new Error(`${name} has no ${version} yet; the bump waits for it.`)
	}
	for (const file of pinFiles) {
		const before = readFileSync(file, "utf8")
		const after = rewritePins(before, version)
		if (after !== before) writeFileSync(file, after)
	}
	console.log(`effect ${version}`)
}
