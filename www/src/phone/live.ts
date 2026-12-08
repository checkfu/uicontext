import * as Native from "@effect/ui-native/Native"
import * as NativeHost from "@effect/ui-native/NativeHost"
import { TestDevice } from "@effect/ui-native/testing"
import { Renderer, RouterStack } from "effect/ui"
import { Locator } from "effect/ui/testing"
import { Context, Effect, Fiber, Schema } from "effect"
import { demos, PhoneRoute, PiecePhone } from "../../../scripts/phones/demos.ts"
import { starters } from "../../../scripts/starters.ts"
import { LayoutProvider } from "../../../src/native/Layout.ts"
import { ThemeProvider, themeFor } from "../../../src/native/Theme.ts"
import { sans } from "./css.ts"
import { makeSurface } from "./fabric.ts"
import { showAlert } from "./alert.ts"

// Runs a piece's demo screen, or a template's native app, live in the page: the real native host
// over a surface made of the page's elements (./fabric.ts), on a stand-in device that follows the
// page's appearance and the frame's size. Loaded only when a reader opens a Native tab.

export type Scheme = "light" | "dark"

export interface Options {
	readonly scheme: Scheme
	/** the screen's size in points */
	readonly width: number
	readonly height: number
	/** points under the status bar, which the screen keeps clear */
	readonly top: number
}

export interface Live {
	readonly setScheme: (scheme: Scheme) => void
	readonly resize: (width: number, height: number) => void
	readonly dispose: () => void
}

/** The root node's tree as test locators see it, each node with its native node beside it. */
interface Found extends Locator.Node {
	readonly native: NativeHost.NativeNode
	readonly children: ReadonlyArray<Found>
}

const project = (n: NativeHost.NativeNode): Found => {
	const children: Array<Found> = []
	for (let k = n.first; k !== undefined; k = k.next) children.push(project(k))
	return n.kind.viewName === "RCTRawText"
		? { text: String(n.props["text"] ?? ""), native: n, children }
		: { tag: n.viewName === "" ? "view" : n.viewName, props: n.props, native: n, children }
}

const start = (
	screen: HTMLElement,
	options: Options,
	app: (services: Context.Context<any>, root: NativeHost.NativeNode) => Effect.Effect<void, unknown, any>,
): Live => {
	// the app's views fill the surface; an alert sits over it
	const root = document.createElement("div")
	root.style.cssText = `position:absolute;inset:0;display:flex;flex-direction:column;padding-top:${options.top}px;font:14px/1.4 ${sans};text-align:start;overflow:hidden`
	screen.append(root)
	const surface = makeSurface(root)
	let scheme = options.scheme
	const paint = (next: Scheme) => {
		scheme = next
		const t = themeFor({ name: "default", scheme: next, reduceMotion: false, fonts: {} })
		root.style.setProperty("--native-canvas", t.color.app)
		root.style.background = t.color.app
		root.style.color = t.color.fg
	}
	paint(options.scheme)
	const device = TestDevice.make("ios")
	device.resize({ width: options.width, height: options.height })
	device.setColorScheme(options.scheme)
	// what the device does that a reader sees: alerts drawn on the screen, links in a new tab
	const modules: Readonly<Record<string, unknown>> = {
		AlertManager: { alertWithArgs: (args: never, done: (key: string, value: unknown) => void) => showAlert(screen, scheme === "dark", args, done) },
		ActionSheetManager: {
			showShareActionSheetWithOptions: (o: { readonly message?: string; readonly url?: string }, _fail: unknown, done: (completed: boolean, activity: string | null) => void) =>
				showAlert(screen, scheme === "dark", { title: "Share", message: [o.message, o.url].filter(Boolean).join("\n"), buttons: [{ 0: "Copy" }, { 1: "Cancel" }], cancelButtonKey: "1" }, (key) => {
					if (key === "0") void navigator.clipboard?.writeText([o.message, o.url].filter(Boolean).join(" ")).catch(() => undefined)
					done(key === "0", key === "0" ? "copy" : null)
				}),
		},
		LinkingManager: {
			...device.module("LinkingManager"),
			openURL: (url: string) => {
				if (/^https?:/u.test(url)) window.open(url, "_blank", "noopener")
				return Promise.resolve(true)
			},
			canOpenURL: () => Promise.resolve(true),
		},
	}
	const native: Native.Device = {
		...device,
		module: (name) => modules[name] ?? device.module(name),
		blur: () => (document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement.blur() : undefined),
	}
	const made = NativeHost.make({ ui: surface.ui, rootTag: 1, device: native })
	const services = Context.make(Renderer.Renderer, { host: made.host }).pipe(Context.add(Native.Host, made.operations), Context.add(Native.Device, native))
	// `app` never returns, so the layers it provides, such as its Router, stay open until disposed
	const fiber = Effect.runFork(
		Effect.scoped(app(services, made.root)).pipe(
			Effect.catchCause((cause) => Effect.sync(() => console.error("The native preview stopped:", cause))),
		) as Effect.Effect<void>,
	)
	return {
		setScheme: (scheme) => {
			paint(scheme)
			device.setColorScheme(scheme)
		},
		resize: (width, height) => device.resize({ width, height }),
		dispose: () => {
			Effect.runFork(Fiber.interrupt(fiber))
			surface.dispose()
			root.remove()
			for (const alert of screen.querySelectorAll("[data-alert]")) alert.remove()
		},
	}
}

/** Whether `slug` has a demo screen to run. */
export const hasDemo = (slug: string) => demos[slug] !== undefined

/** Runs piece `slug`'s demo screen in `screen`, pressed into the state its drawing shows. */
export const startPiece = (slug: string, screen: HTMLElement, options: Options): Live =>
	start(screen, options, (services, node) =>
		Effect.gen(function* () {
			yield* Renderer.mount(PiecePhone, { slug, name: "default", scheme: "system" }, node).pipe(Effect.provideContext(services))
			const act = demos[slug]?.act
			if (act === undefined) return
			// after the first render lands
			yield* Effect.sleep(0)
			yield* act({
				fire: (locator: Locator.Locator, event: string, payload: unknown) =>
					Effect.sync(() => {
						const found = Locator.get(project(node), locator) as Found
						const events = found.native.events
						const handler = events?.handlers[event]
						if (events !== undefined && handler !== undefined) events.dispatch(event, handler, payload)
					}),
			} as never).pipe(Effect.ignore)
		}).pipe(Effect.andThen(Effect.never), Effect.provide(RouterStack.layer({ routes: PhoneRoute }))))

const entries = import.meta.glob<string>("../../../src/templates/*/native/main.ts", { query: "?raw", import: "default" })
const apps = import.meta.glob<Readonly<Record<string, unknown>>>("../../../src/templates/*/native/App.ts")
const routeSets = import.meta.glob<Readonly<Record<string, unknown>>>("../../../src/templates/*/routes.ts")

/** Runs template `slug`'s native app in `screen`, over its sample services, at its first screen. */
export const startTemplate = async (slug: string, screen: HTMLElement, options: Options): Promise<Live | undefined> => {
	const dir = starters[slug]?.dir
	const entry = dir === undefined ? undefined : await entries[`../../../src/templates/${dir}/native/main.ts`]?.()
	const appName = entry?.match(/import \{ (\w+) \} from "\.\/App\.ts"/u)?.[1]
	const routesName = entry?.match(/import \{ (\w+) \} from "\.\.\/routes\.ts"/u)?.[1]
	if (appName === undefined || routesName === undefined) return undefined
	// the app's root: its stack of routes in, its screens out
	const App = (await apps[`../../../src/templates/${dir}/native/App.ts`]!())[appName] as (h: Native.H<never>, options: { readonly key: string; readonly props: { readonly stack: unknown } }) => never
	const routes = (await routeSets[`../../../src/templates/${dir}/routes.ts`]!())[routesName] as typeof PhoneRoute
	const Root = Native.component({ name: "TemplatePhone", props: Schema.Struct({ stack: RouterStack.Stack(routes) }), model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => App(h, { key: "app", props: { stack: h.props.stack } }) }) }),
	})
	return start(screen, options, (services, node) =>
		Effect.flatMap(RouterStack.props(routes), (props) => Renderer.mount(Root, props, node).pipe(Effect.provideContext(services))).pipe(
			Effect.andThen(Effect.never),
			Effect.provide(RouterStack.layer({ routes })),
		))
}
