import { mkdir, rm, writeFile } from "node:fs/promises"
import type { Effect as Run } from "effect"
import { fileURLToPath } from "node:url"
import "./phones/native-loader.ts"
import { multiHost } from "./hosts.ts"
import { screen } from "./phones/render.ts"

// Draws each piece's native view for the docs' Phone preview: one file per piece and theme, under
// www/public/phone/<slug>/<theme>.html, holding the light and the dark screen (the page's
// appearance shows one). The site build runs it; the docs show a Phone tab only for the pieces
// listed in www/src/generated/phones.json. A few seconds, with no browser and no device.

// after the loader, which the kit's picture views need
const Native = await import("@effect/ui-native/Native")
const { Play, TestHost } = await import("effect/ui/testing")
const { Effect, Schema } = await import("effect")
const { ThemeProvider, themeFor, themeSource } = await import("../src/native/Theme.ts")
const { languages } = await import("../src/native/tokens.ts")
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
	}).pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.provide(RouterStack.layer({ routes: PhoneRoute })), (run) => Effect.runPromise(run as Run.Effect<string, unknown>))

await rm(out, { recursive: true, force: true })
for (const slug of slugs) {
	await mkdir(`${out}${slug}`, { recursive: true })
	for (const name of Object.keys(languages)) {
		const drawn: Array<string> = []
		for (const scheme of ["light", "dark"] as const) {
			drawn.push(`<div class="when-${scheme}">${await draw(slug, name, scheme)}</div>`)
		}
		// the marker tells a drawing from the dev server's fallback page
		await writeFile(`${out}${slug}/${name}.html`, `<!--phone-->${drawn.join("")}`)
	}
}

await mkdir(generated, { recursive: true })
await writeFile(`${generated}phones.json`, `${JSON.stringify(slugs)}\n`)
console.log(`Drew ${slugs.length} pieces on a phone.`)
