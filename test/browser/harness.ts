import { BrowserHost } from "effect/ui/html"
import { Effect, Fiber, Layer } from "effect"
import { vi } from "vitest"

// Shared by the browser tests: mount a component in this page with Effect UI's real browser host,
// and wait for the page to show something.

declare module "vitest/browser" {
	interface BrowserCommands {
		/**
		 * a real mouse drag of the element `selector` finds, by `dx`, `dy`, held still `hold` ms before
		 * letting go; or, given `flick`, a quick one lasting `flick` ms by its events' clock (vitest.browser.config.ts)
		 */
		dragBy: (selector: string, dx: number, dy: number, hold?: number, flick?: number) => Promise<void>
		/** a real pointer moving to the element `selector` finds (offset by `dx`, `dy`) in `steps` moves, and pressing there with `click` */
		pointTo: (selector: string, steps: number, dx?: number, dy?: number, click?: boolean) => Promise<void>
		press: (down: boolean) => Promise<void>
		/** slows the page's CPU by `rate`, 1 being full speed (vitest.browser.config.ts) */
		throttleCpu: (rate: number) => Promise<void>
		/** a touch screen: `(pointer: coarse)` matches while it's on (vitest.browser.config.ts) */
		touchScreen: (on: boolean) => Promise<void>
	}
}

/** Mounts `component` in a fresh element of the page; `dispose` unmounts it. */

// Long enough for a loaded CI runner; a condition that never holds still fails, only later.
const WAIT = 10_000

export const mount = (
	component: any,
	props: unknown,
	options: {
		readonly width?: number
		readonly height?: number
		/** services the component reads (an AgentConfirm queue) */
		readonly layer?: Layer.Layer<never>
	} = {},
) => {
	const root = document.createElement("div")
	root.style.setProperty("width", `${options.width ?? 1000}px`)
	root.style.setProperty("height", `${options.height ?? 600}px`)
	document.body.append(root)
	// the browser tests mount components that need nothing from outside but `layer`
	const mounted = BrowserHost.mount(component, props as never, root) as Layer.Layer<never>
	const app = options.layer === undefined ? mounted : Layer.provide(mounted, options.layer)
	const fiber = Layer.launch(app).pipe(Effect.runFork)
	return {
		root,
		dispose: async () => {
			await Effect.runPromise(Fiber.interrupt(fiber))
			root.remove()
		},
	}
}

/** The first element matching `selector`, once there is one. */
export const find = <E extends Element = HTMLElement>(root: ParentNode, selector: string) =>
	vi.waitFor(
		() => {
			const found = root.querySelector<E>(selector)
			if (found === null) throw new Error(`Nothing matches ${selector} yet.`)
			return found
		},
		{ timeout: WAIT },
	)

/** Waits until `check` holds. */
export const until = (check: () => boolean, what: string) =>
	vi.waitFor(
		() => {
			if (!check()) throw new Error(`Still waiting: ${what}`)
		},
		{ timeout: WAIT },
	)

/**
 * Waits `count` animation frames: the browser's layout, observer callbacks and the page's own updates
 * run between them. For a check that something did not happen, wait on a later step instead when the
 * test has one.
 */
export const frames = async (count = 2) => {
	for (let i = 0; i < count; i++) await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
}

/** What a screen reader calls `element`: its aria-label, or its text outside aria-hidden parts. */
export const spokenName = (element: Element): string => {
	const label = element.getAttribute("aria-label")
	if (label !== null) return label
	const words = (node: Node): string =>
		node instanceof Element
			? node.getAttribute("aria-hidden") === "true" ? "" : Array.from(node.childNodes, words).join("")
			: node.textContent ?? ""
	return words(element).trim()
}

/** Puts the caret at the end of `element`'s text. */
export const caretAtEnd = (element: Node) => {
	const range = document.createRange()
	range.selectNodeContents(element)
	range.collapse(false)
	const selection = window.getSelection()!
	selection.removeAllRanges()
	selection.addRange(range)
}
