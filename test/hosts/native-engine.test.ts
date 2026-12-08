import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { TestDevice } from "@effect/ui-native/testing"
import type { Component, Router, View } from "effect/ui"
import * as RouterStack from "effect/ui/RouterStack"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// Each template's native app as a phone's JavaScript engine loads it, which a browser or Node hides:
// no plural rules, relative times, lists, locales or date ranges in Intl, no File class, and no
// `import.meta` under Metro. Every native entry has to load and draw its first screen anyway.

for (const name of ["PluralRules", "RelativeTimeFormat", "ListFormat", "DisplayNames", "Segmenter", "Locale"] as const) {
	Reflect.deleteProperty(Intl, name)
}
Reflect.deleteProperty(Array.prototype, "toSorted")
Reflect.deleteProperty(Intl.DateTimeFormat.prototype, "formatRange")
for (const name of ["File", "Blob", "structuredClone"] as const) Reflect.deleteProperty(globalThis, name)
Reflect.deleteProperty(globalThis.crypto, "randomUUID")
// what NativeApp.register talks to on a device
Reflect.set(globalThis, "RN$registerCallableModule", () => undefined)

const templates = readdirSync("src/templates").filter((dir) => existsSync(`src/templates/${dir}/native/main.ts`))

const files = (dir: string): ReadonlyArray<string> =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [join(dir, entry.name)] : [],
	)

describe("native apps on a phone's engine", () => {
	// Metro leaves import.meta itself unset: read it only in a browser, behind a check for a location
	it("no source reads import.meta outside a browser", () => {
		const unguarded = files("src").flatMap((file) =>
			readFileSync(file, "utf8").split("\n").flatMap((line, i) =>
				/^\s*(\/\/|\*)/u.test(line) || !line.includes("import.meta") || /typeof location !== "undefined" && import\.meta\.env\?\./u.test(line) ? [] : [`${file}:${i + 1}`],
			),
		)
		expect(unguarded).toEqual([])
	})

	for (const dir of templates) {
		it(`${dir} loads and draws its first screen`, async () => {
			const entry = readFileSync(`src/templates/${dir}/native/main.ts`, "utf8")
			const app = /import \{ (\w+) \} from "\.\/App\.ts"/u.exec(entry)?.[1]
			const routes = /import \{ (\w+) \} from "\.\.\/routes\.ts"/u.exec(entry)?.[1]
			expect(app && routes, dir).toBeTruthy()
			await import(`../../src/templates/${dir}/native/main.ts`)
			const App = (await import(`../../src/templates/${dir}/native/App.ts`))[app!] as Component.Members<string, any, any, any, any, never, View.Elements>
			const Routes = (await import(`../../src/templates/${dir}/routes.ts`))[routes!] as Router.Routes
			await Effect.gen(function* () {
				const play = yield* Play.make(App, RouterStack.props(Routes))
				expect(play.root.text().trim(), `${dir} draws no text`).not.toBe("")
			}).pipe(
				Effect.scoped,
				Effect.provide(Layer.mergeAll(NativeRouter.layer({ routes: Routes }), Layer.succeed(SampleLatency, 0)).pipe(Layer.provideMerge(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))))),
				Effect.runPromise,
			)
		}, 30_000)
	}
})
