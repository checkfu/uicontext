import { TestDevice } from "@effect/ui-native/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"

// Finding native elements the way a screen reader does: by role and accessible name, as
// HtmlLocator.role does in the browser. A name is the element's accessibilityLabel, else its text.

const nameOf = (node: Locator.Node) => {
	const label = node.props?.accessibilityLabel
	return typeof label === "string" ? label : Locator.textOf(node)
}

export const role = (role: string, options: { readonly name?: string | RegExp; readonly checked?: boolean } = {}): Locator.Locator =>
	Locator.make(`role=${role}${options.name === undefined ? "" : ` name=${String(options.name)}`}${options.checked === undefined ? "" : ` checked=${options.checked}`}`, (root) =>
		Locator.elements(root).filter((node) => {
			if (node.props?.role !== role) return false
			if (options.checked !== undefined && ((node.props?.accessibilityState as { readonly checked?: boolean } | undefined)?.checked === true) !== options.checked) return false
			const want = options.name
			if (want === undefined) return true
			const name = nameOf(node)
			return typeof want === "string" ? name === want : want.test(name)
		}),
	)

/** The style a native element is drawn with: its style props, merged. */
export const styleOf = (node: Locator.Node): Readonly<Record<string, unknown>> => node.props ?? {}

/**
 * Runs a Play journey on the test host. A component whose content may need something the types
 * can't see reads as needing `unknown`; the test host gives a journey all it needs. The device is
 * a phone's, for the pieces that measure or ask it something, such as a sheet above the keyboard.
 */
export const run = <A, E>(effect: Effect.Effect<A, E, unknown>): Promise<A> =>
	(effect as Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))), Effect.runPromise)

/** The props a type requires. */
type RequiredKeys<T> = { readonly [K in keyof T]-?: Record<never, never> extends Pick<T, K> ? never : K }[keyof T]

/**
 * Whether a native piece takes the web piece's options: `true`, or the first prop it misses or
 * reads as another type, or a prop it requires that the web piece doesn't. Leave out of `Web` what
 * only a browser has (StyleX's `style`, a form's `name`), each with why.
 */
export type Accepts<Native, Web> =
	{ readonly [K in keyof Web]-?: K extends keyof Native ? (Web[K] extends Native[K] ? true : K) : K }[keyof Web] extends infer Missing
		? [Missing] extends [true]
			? [Exclude<RequiredKeys<Native>, RequiredKeys<Web>>] extends [never] ? true : Exclude<RequiredKeys<Native>, RequiredKeys<Web>>
			: Exclude<Missing, true>
		: never

/** Holds at compile time: `parity<Accepts<NativeOptions, WebOptions>>(true)`. */
export const parity = <T extends true>(_: T) => _

/**
 * The bar's title on a screen that heads itself (LargeTitle.ts `headedPage`): its text, and how far
 * the screen scrolls before it shows. Undefined when the bar's title doesn't follow the screen.
 */
export const headedBar = (root: { readonly all: (locator: Locator.Locator) => ReadonlyArray<Locator.Node> }): { readonly title: string; readonly past: number } | undefined => {
	const nodes = root.all(Locator.make("every element", (node) => Locator.elements(node)))
	const sources = new Set(nodes.map((n) => String(n.props?.["animationSource"] ?? "")).filter((source) => source.startsWith("page:")))
	const faded = nodes.find((n) => n.props?.["pointerEvents"] === "none" && Locator.textOf(n) !== "" && [...sources].some((source) => JSON.stringify(n.props?.["animation"] ?? null).includes(`"${source}"`)))
	const range = JSON.stringify(faded?.props?.["animation"] ?? null).match(/"inputRange":\[(-?[\d.]+),(-?[\d.]+)\]/u)
	return faded === undefined || range === null ? undefined : { title: Locator.textOf(faded), past: Number(range[2]) }
}
