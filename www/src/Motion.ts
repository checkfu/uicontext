import { Mount } from "effect/ui"
import { Effect, Stream } from "effect"

// DOM-only behavior the site's chrome needs and no Model holds: where a tab row's indicator sits.
// The mount writes CSS variables and data attributes the view never sets, so the renderer and the
// mount never fight over a value.

const listen = (setup: () => () => void) =>
	Stream.callback<never>(() => Effect.acquireRelease(Effect.sync(setup), (cleanup) => Effect.sync(cleanup)))

/**
 * Slides a tab row's indicator under its selected tab. The row is the mounted element; the tab is the
 * child with `aria-selected="true"` or `aria-pressed="true"`. CSS draws the indicator from
 * `--indicator-x` and `--indicator-width`, and animates only once `data-indicator="ready"`, so the
 * first placement doesn't slide in from the left.
 */
export const TrackIndicator = Mount.makeStream("Site.TrackIndicator", {}, (node: HTMLElement) =>
	listen(() => {
		let frame = 0
		// arrow keys move the selection many times in a row; the indicator keeps up instead of sliding
		let keyed = false
		const onKey = () => (keyed = true)
		const onPointer = () => (keyed = false)
		node.addEventListener("keydown", onKey)
		node.addEventListener("pointerdown", onPointer)
		const place = () => {
			const active = node.querySelector<HTMLElement>(':scope > [aria-selected="true"], :scope > [aria-pressed="true"]')
			if (active === null) {
				node.removeAttribute("data-indicator")
				return
			}
			if (keyed && node.getAttribute("data-indicator") === "ready") {
				node.setAttribute("data-indicator", "placed")
				cancelAnimationFrame(frame)
				frame = requestAnimationFrame(() => node.setAttribute("data-indicator", "ready"))
			}
			node.style.setProperty("--indicator-x", `${active.offsetLeft}px`)
			node.style.setProperty("--indicator-width", `${active.offsetWidth}px`)
			if (!node.hasAttribute("data-indicator")) {
				node.setAttribute("data-indicator", "placed")
				frame = requestAnimationFrame(() => node.setAttribute("data-indicator", "ready"))
			}
		}
		place()
		const mutations = new MutationObserver(place)
		mutations.observe(node, { subtree: true, attributes: true, attributeFilter: ["aria-selected", "aria-pressed"], childList: true })
		const resize = new ResizeObserver(place)
		resize.observe(node)
		document.fonts?.ready.then(place, () => undefined)
		return () => {
			cancelAnimationFrame(frame)
			node.removeEventListener("keydown", onKey)
			node.removeEventListener("pointerdown", onPointer)
			mutations.disconnect()
			resize.disconnect()
		}
	}),
)
