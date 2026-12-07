import { mkdir, rm, writeFile } from "node:fs/promises"
import type { Effect as Run } from "effect"
import { fileURLToPath } from "node:url"
import "./phones/native-loader.ts"
import { multiHost } from "./hosts.ts"
import { screen } from "./phones/render.ts"

// Draws each piece's native view for the docs' Phone preview: one file per piece, at
// www/public/phone/<slug>.html, holding the light and the dark screen (the page's
// appearance shows one). The site build runs it; the docs show a Phone tab only for the pieces
// listed in www/src/generated/phones.json. A few seconds, with no browser and no device.

// after the loader, which the kit's picture views need
const Native = await import("@effect/ui-native/Native")
const { Play, TestHost } = await import("effect/ui/testing")
const { Effect, Layer, Schema } = await import("effect")
const { TestDevice } = await import("@effect/ui-native/testing")
const { ThemeProvider, themeFor, themeSource } = await import("../src/native/Theme.ts")
const RouterStack = await import("effect/ui/RouterStack")
const { demos, Message, PhoneRoute } = await import("./phones/demos.ts")

const out = fileURLToPath(new URL("../www/public/phone/", import.meta.url))
const generated = fileURLToPath(new URL("../www/src/generated/", import.meta.url))

const native = Object.entries(multiHost).filter(([, piece]) => piece.views.native !== undefined).map(([slug]) => slug)
const missing = native.filter((slug) => demos[slug] === undefined)
if (missing.length > 0) console.warn(`No Phone preview yet for ${missing.join(", ")}: add one to scripts/phones/demos.ts.`)
const slugs = native.filter((slug) => demos[slug] !== undefined)

// the screen reads the theme the provider above it shares
const Screen = Native.component({ name: "PhoneScreen", props: Schema.Struct({ slug: Schema.String }), model: Schema.Struct({}), message: Message, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) => h.view.style({ flex: 1 }).children(demos[h.props.slug]!.view(h)),
})

const Phone = Native.component({
	name: "Phone",
	props: Schema.Struct({ slug: Schema.String, name: Schema.String, scheme: Schema.Literals(["light", "dark"]) }),
	model: Schema.Struct({}),
	message: Message,
}).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) => ThemeProvider(h, { props: { name: h.props.name, scheme: h.props.scheme }, view: () => Screen(h, { props: { slug: h.props.slug } }) }),
})

const draw = (slug: string, name: string, scheme: "light" | "dark") =>
	Effect.gen(function* () {
		const play = yield* Play.make(Phone, { slug, name, scheme })
		const act = demos[slug]!.act
		if (act !== undefined) yield* act(play as never)
		// drawn before the scope closes, which unmounts the tree
		const t = themeFor({ name, scheme, reduceMotion: false, fonts: {} })
		return screen(play.root.container, t.color.app, t.color.fg)
	}).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))), Effect.provide(RouterStack.layer({ routes: PhoneRoute })), (run) => Effect.runPromise(run as Run.Effect<string, unknown>))

await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })
for (const slug of slugs) {
	const drawn: Array<string> = []
	for (const scheme of ["light", "dark"] as const) {
		drawn.push(`<div class="when-${scheme}">${await draw(slug, "default", scheme)}</div>`)
	}
	// the marker tells a drawing from the dev server's fallback page
	await writeFile(`${out}${slug}.html`, `<!--phone-->${drawn.join("")}`)
}

// Each template's native app at its first screen, over its sample services, in both schemes:
// www/public/phone/templates/<slug>.html. Its entry, native/main.ts, names the app and the routes.
const { readFile } = await import("node:fs/promises")
const { starters } = await import("./starters.ts")
const { LayoutProvider } = await import("../src/native/Layout.ts")
const { SampleLatency } = await import("../src/templates/shared/sample.ts")
const templates: Array<string> = []
await mkdir(`${out}templates`, { recursive: true })
for (const [slug, { dir }] of Object.entries(starters)) {
	const entry = await readFile(new URL(`../src/templates/${dir}/native/main.ts`, import.meta.url), "utf8").catch(() => undefined)
	const appName = entry?.match(/import \{ (\w+) \} from "\.\/App\.ts"/u)?.[1]
	const routesName = entry?.match(/import \{ (\w+) \} from "\.\.\/routes\.ts"/u)?.[1]
	if (appName === undefined || routesName === undefined) continue
	const App = (await import(`../src/templates/${dir}/native/App.ts`))[appName]
	// typed as any route set: the drawing only needs one to stack screens on
	const routes = (await import(`../src/templates/${dir}/routes.ts`))[routesName] as typeof PhoneRoute
	const Root = Native.component({ name: "TemplatePhone", props: Schema.Struct({ stack: RouterStack.Stack(routes) }), model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => App(h, { key: "app", props: { stack: h.props.stack } }) }) }),
	})
	const drawTemplate = (scheme: "light" | "dark") =>
		Effect.gen(function* () {
			;(yield* TestDevice.TestDevice).setColorScheme(scheme)
			const play = yield* Play.make(Root, RouterStack.props(routes))
			// the sample services answer at once; let the queries land
			for (let i = 0; i < 50; i++) yield* Effect.yieldNow
			yield* Effect.promise(() => new Promise((done) => setTimeout(done, 300)))
			for (let i = 0; i < 50; i++) yield* Effect.yieldNow
			const t = themeFor({ name: "default", scheme, reduceMotion: false, fonts: {} })
			return screen(play.root.container, t.color.app, t.color.fg)
		}).pipe(
			Effect.scoped,
			Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes }), Layer.succeed(SampleLatency, 0))),
			(run) => Effect.runPromise(run as Run.Effect<string, unknown>),
		)
	try {
		const drawn = [`<div class="when-light">${await drawTemplate("light")}</div>`, `<div class="when-dark">${await drawTemplate("dark")}</div>`]
		await writeFile(`${out}templates/${slug}.html`, `<!--phone-->${drawn.join("")}`)
		templates.push(slug)
	} catch (error) {
		console.warn(`Couldn't draw the ${slug} template's native app: ${String(error).slice(0, 200)}`)
	}
}

await mkdir(generated, { recursive: true })
await writeFile(`${generated}phones.json`, `${JSON.stringify(slugs)}\n`)
await writeFile(`${generated}phone-templates.json`, `${JSON.stringify(templates)}\n`)
console.log(`Drew ${slugs.length} pieces and ${templates.length} templates on a phone.`)
