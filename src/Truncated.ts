import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "./Sx.ts"

// Text cut short with "…" shows whole on hover. One listener on the document gives such text a title
// while the pointer is over it, and only while it is cut short, so text that fits never gets a
// tooltip. Pieces that truncate import this module; it installs itself once, in a browser.

const given = new WeakSet<Element>()

/** The element under the pointer, or one of its near ancestors, whose text ends in an ellipsis. */
const cutShort = (target: Element | null): HTMLElement | undefined => {
	let el = target
	for (let depth = 0; el instanceof HTMLElement && depth < 4; depth++, el = el.parentElement) {
		const style = getComputedStyle(el)
		const ellipsis = style.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1
		const clamped = style.webkitLineClamp !== "none" && style.webkitLineClamp !== "" && el.scrollHeight > el.clientHeight + 1
		if (ellipsis || clamped) return el
	}
	return undefined
}

const over = (event: Event) => {
	const el = cutShort(event.target instanceof Element ? event.target : null)
	// a title of its own, or around it, already says it
	if (el === undefined || el.closest("[title]") !== null) return
	const text = (el.textContent ?? "").replace(/\s+/gu, " ").trim()
	if (text === "") return
	el.title = text
	given.add(el)
}

const out = (event: Event) => {
	for (let el = event.target instanceof Element ? event.target : null; el !== null; el = el.parentElement) {
		if (given.has(el)) {
			el.removeAttribute("title")
			given.delete(el)
		}
	}
}

const key = Symbol.for("uicontext/truncated-title")
if (typeof document !== "undefined" && !(key in document)) {
	Object.defineProperty(document, key, { value: true })
	document.addEventListener("pointerover", over, { passive: true })
	document.addEventListener("pointerout", out, { passive: true })
}

const cell = stylex.create({
	// the label gives way, down to nothing; icons and keys beside it keep their size
	text: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
})

// one prototype per `h`: the builder's own, with `children` putting text in a cell that can shrink
const labelled = new WeakMap<object, object>()

/**
 * The builder, with its text children each in a cell that ends in "…" when the element has less room
 * than its text (a button, a badge). The text stays whole in the element's name, and shows on hover.
 */
export const labelCell = <B extends object>(h: Pick<Html.H<any>, "span">, builder: B): B => {
	let proto = labelled.get(h)
	if (proto === undefined || Object.getPrototypeOf(proto) !== Object.getPrototypeOf(builder)) {
		const base = Object.getPrototypeOf(builder) as { children: (...inputs: Array<unknown>) => unknown }
		proto = Object.create(base, {
			children: {
				value(this: unknown, ...inputs: Array<unknown>) {
					return base.children.call(this, ...inputs.map((input) =>
						typeof input === "string" || typeof input === "number" ? h.span.attrs(sx(cell.text)).children(String(input)) : input))
				},
			},
		}) as object
		labelled.set(h, proto)
	}
	return Object.setPrototypeOf(builder, proto) as B
}
