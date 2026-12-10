import * as Native from "@effect/ui-native/Native"
import * as NativeHost from "@effect/ui-native/NativeHost"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { TestDevice } from "@effect/ui-native/testing"
import { Renderer, RouterStack } from "effect/ui"
import { Locator } from "effect/ui/testing"
import { Context, Effect, Fiber, Layer, Schema } from "effect"
import { type Demo, PhoneRoute, phoneOf } from "../../../scripts/phones/demo.ts"
import { starters } from "../../../scripts/starters.ts"
import { LayoutProvider } from "../../../src/native/Layout.ts"
import { ThemeProvider, themeFor } from "../../../src/native/Theme.ts"
import { sans } from "./css.ts"
import { makeSurface } from "./fabric.ts"
import { makeAnimatedModule } from "./animated.ts"
import { showAlert, showDialog } from "./alert.ts"

// Runs a piece's demo screen, or a template's native app, live in the page: the real native host
// over a surface made of the page's elements (./fabric.ts), on a stand-in device that follows the
// page's appearance and the frame's size, as iOS or Android. Loaded only when a reader opens a Native tab.

export type Scheme = "light" | "dark"
export type Os = "ios" | "android"

export interface Options {
	readonly scheme: Scheme
	/** the platform the app runs as: its `Platform.OS`, its host views and how they're drawn */
	readonly os: Os
	/** the screen's size in points */
	readonly width: number
	readonly height: number
	/** points under the status bar, which the screen keeps clear */
	readonly top: number
	/** points over the home indicator or gesture bar, which a safe area keeps clear */
	readonly bottom: number
	/** the system's text size: 1 is the default */
	readonly fontScale?: number
}

// what the platform draws when the app names no color, light and dark
const defaults: Readonly<Record<Os, Readonly<Record<string, readonly [string, string]>>>> = {
	ios: { "--native-switch-on": ["#34c759", "#30d158"], "--native-switch-off": ["rgba(120,120,128,.16)", "rgba(120,120,128,.32)"] },
	android: {
		"--native-accent": ["#009688", "#80cbc4"],
		"--native-switch-off": ["rgba(0,0,0,.38)", "rgba(255,255,255,.3)"],
		"--native-thumb": ["#fafafa", "#bdbdbd"],
		"--native-disc": ["#fff", "#2c2c2c"],
	},
}

export interface Live {
	readonly setScheme: (scheme: Scheme) => void
	/** the screen's size in points, and its insets when the device changes */
	readonly resize: (width: number, height: number, insets?: { readonly top: number; readonly bottom: number }) => void
	readonly dispose: () => void
}

/** What Android's alert module is asked to show. */
interface AndroidAlert {
	readonly title?: string
	readonly message?: string
	readonly cancelable?: boolean
	readonly buttonPositive?: string
	readonly buttonNegative?: string
	readonly buttonNeutral?: string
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
	const device = TestDevice.make(options.os)
	const insets = { top: options.top, bottom: options.bottom }
	if (options.fontScale !== undefined) device.setFontScale(options.fontScale)
	const surface = makeSurface(root, { os: options.os, insets, back: () => device.pressBack(), ...(options.fontScale === undefined ? {} : { fontScale: options.fontScale }) })
	let scheme = options.scheme
	const paint = (next: Scheme) => {
		scheme = next
		const t = themeFor({ name: "default", scheme: next, reduceMotion: false, fonts: {} })
		for (const [name, pair] of Object.entries(defaults[options.os])) root.style.setProperty(name, pair[next === "dark" ? 1 : 0])
		root.style.setProperty("--native-canvas", t.color.app)
		root.style.background = t.color.app
		root.style.color = t.color.fg
	}
	paint(options.scheme)
	device.resize({ width: options.width, height: options.height })
	device.setColorScheme(options.scheme)
	// what the device does that a reader sees: alerts drawn on the screen, links in a new tab
	const share = (text: string, done: (shared: boolean) => void) =>
		(options.os === "ios" ? showAlert : showDialog)(screen, scheme === "dark", { title: "Share", message: text, buttons: [{ 0: "Copy" }, { 1: "Cancel" }], cancelButtonKey: "1" }, (key) => {
			if (key === "0") void navigator.clipboard?.writeText(text.replaceAll("\n", " ")).catch(() => undefined)
			done(key === "0")
		})
	const openURL = (url: string) => {
		if (/^https?:/u.test(url)) window.open(url, "_blank", "noopener")
		return Promise.resolve(true)
	}
	// an app that asks for light status bar text (a dark viewer over a light app, such as Lightbox)
	// gets it on the clock and icons drawn over the screen (phoneChrome's SystemBars read
	// --native-bar); dark text is what the scheme already draws, and an app's own scheme can lag the
	// site's when the reader switches it, so only light is taken
	const manager = device.module("StatusBarManager") as { readonly setStyle?: (style: string, animated?: boolean) => void }
	const statusBar = {
		...manager,
		getConstants: () => ({ HEIGHT: insets.top }),
		setStyle: (style: string, animated?: boolean) => {
			manager.setStyle?.(style, animated)
			if (style === "light-content" && scheme !== "dark") screen.parentElement?.style.setProperty("--native-bar", "#fff")
			else screen.parentElement?.style.removeProperty("--native-bar")
		},
	}
	const modules: Readonly<Record<string, unknown>> = options.os === "android" ? {
		DialogManagerAndroid: {
			...(device.module("DialogManagerAndroid") as object),
			showAlert: (config: AndroidAlert, _fail: unknown, done: (action: string, key?: number) => void) => {
				// the buttons left to right: neutral, then negative, then positive
				const buttons = ([[config.buttonNeutral, -3], [config.buttonNegative, -2], [config.buttonPositive, -1]] as const).filter(([text]) => text !== undefined)
				showDialog(screen, scheme === "dark", {
					...(config.title === undefined ? {} : { title: config.title }),
					...(config.message === undefined ? {} : { message: config.message }),
					buttons: buttons.map(([text, key]) => ({ [key]: text! })),
					...(config.cancelable === true ? { cancelButtonKey: "dismissed" } : {}),
				}, (key) => (key === "dismissed" ? done("dismissed") : done("buttonClicked", Number(key))))
			},
		},
		ShareModule: {
			share: (content: { readonly message?: string; readonly title?: string }) =>
				new Promise((resolve) => share(content.message ?? "", (shared) => resolve({ action: shared ? "sharedAction" : "dismissedAction" }))),
		},
		IntentAndroid: { ...(device.module("IntentAndroid") as object), openURL, canOpenURL: () => Promise.resolve(true) },
		StatusBarManager: statusBar,
	} : {
		StatusBarManager: statusBar,
		AlertManager: { alertWithArgs: (args: never, done: (key: string, value: unknown) => void) => showAlert(screen, scheme === "dark", args, done) },
		ActionSheetManager: {
			showShareActionSheetWithOptions: (o: { readonly message?: string; readonly url?: string }, _fail: unknown, done: (completed: boolean, activity: string | null) => void) =>
				share([o.message, o.url].filter(Boolean).join("\n"), (shared) => done(shared, shared ? "copy" : null)),
		},
		LinkingManager: { ...device.module("LinkingManager"), openURL, canOpenURL: () => Promise.resolve(true) },
	}
	// animations run in the page, and scroll views drive the values that follow them
	const valueListeners = new Set<(payload: unknown) => void>()
	const animatedModule = makeAnimatedModule({ style: surface.animate }, (_event, payload) => {
		for (const listener of valueListeners) listener(payload)
	})
	surface.onScroll(animatedModule.scrolled)
	const native: Native.Device = {
		...device,
		module: (name) => (name === "NativeAnimatedModule" ? animatedModule.module : modules[name] ?? device.module(name)),
		on: (event, listener) => {
			if (event !== "onAnimatedValueUpdate") return device.on(event, listener)
			valueListeners.add(listener)
			return () => valueListeners.delete(listener)
		},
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
		resize: (width, height, next) => {
			if (next !== undefined) {
				insets.top = next.top
				insets.bottom = next.bottom
				root.style.paddingTop = `${next.top}px`
			}
			device.resize({ width, height })
		},
		dispose: () => {
			Effect.runFork(Fiber.interrupt(fiber))
			surface.dispose()
			root.remove()
			for (const alert of screen.querySelectorAll("[data-alert]")) alert.remove()
		},
	}
}

// each piece's demo is its own module, loaded when its page runs it
const demos: Readonly<Record<string, () => Promise<Demo>>> = Object.fromEntries(
	Object.entries(import.meta.glob<Demo>("../../../scripts/phones/demos/*.ts", { import: "default" })).map(([path, load]) => [path.slice(path.lastIndexOf("/") + 1, -3), load]),
)

/** Whether `slug` has a demo screen to run. */
export const hasDemo = (slug: string) => demos[slug] !== undefined

/** Runs piece `slug`'s demo screen in `screen`, pressed into the state its drawing shows. */
export const startPiece = (slug: string, screen: HTMLElement, options: Options): Live =>
	start(screen, options, (services, node) =>
		Effect.gen(function* () {
			const load = demos[slug]
			if (load === undefined) return
			const demo = yield* Effect.promise(load)
			yield* Renderer.mount(phoneOf(demo), { name: "default", scheme: "system" }, node).pipe(Effect.provideContext(services))
			const act = demo.act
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
			// the app's own Router, as its entry has it: a history in memory, with Android's Back
			Effect.provide(NativeRouter.layer({ routes }).pipe(Layer.provide(Layer.succeedContext(services)))),
		))
}
