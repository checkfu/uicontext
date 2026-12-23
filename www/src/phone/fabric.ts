import type { NativeNode, UIManager } from "@effect/ui-native/NativeHost"
import { argb, css, lines, pictureTint, type Props, sans, textBlock } from "./css.ts"

// The surface a native app draws on, made of the page's own elements: the part of the platform's
// renderer the native host talks to, so the real host, the kit's touch handling and every view run
// as they do on a phone. Views become boxes with React Native's flexbox defaults (./css.ts), text
// fields real inputs, scroll views scrolling boxes; touches, scrolls, typing and sizes go back to
// the host as the platform's events. The platform's own controls (switch, spinner, scroll edges,
// ripple, Back) are drawn as iOS or Android draws them, from the props the host sends each; the
// native animation driver isn't here, so values it would ease jump.

/** A committed view, as the host hands it over: persistent, so a change is a new one with the same tag. */
interface Shadow {
	readonly tag: number
	readonly viewName: string
	readonly props: Props
	readonly children: Array<Shadow>
	readonly handle: NativeNode
}

type Kind = "view" | "scroll" | "text" | "span" | "raw" | "input" | "switch" | "spinner" | "modal" | "image" | "svg" | "path" | "video" | "camera"

/** The platform the surface draws, and the screen's edges a safe area keeps clear of, in points. */
export interface Platform {
	readonly os: "ios" | "android"
	readonly insets: { readonly top: number; readonly bottom: number }
	/** Android's Back, when no modal takes it */
	readonly back: () => void
	/** the reader's text size, as the system's setting: 1 is the default; text that allows it grows */
	readonly fontScale?: number
}

interface Entry {
	readonly tag: number
	kind: Kind
	node: HTMLElement | SVGElement | Text
	readonly handle: NativeNode
	readonly viewName: string
	shadow: Shadow | undefined
	/** the last layout sent, to send only changes */
	layout?: string
	/** a switch's value as last drawn */
	on?: boolean
	/** a text field's count of edits, which the host needs back with its text */
	edits?: number
	/** a safe area's padding, from where it sits against the screen's insets */
	pad?: string
}

const svgNs = "http://www.w3.org/2000/svg"

const kindOf = (viewName: string): Kind => {
	switch (viewName) {
		case "RCTRawText":
			return "raw"
		case "RCTText":
		case "RCTParagraph":
			return "text"
		case "RCTVirtualText":
			return "span"
		case "RCTScrollView":
		case "AndroidHorizontalScrollView":
			return "scroll"
		case "RCTSinglelineTextInputView":
		case "RCTMultilineTextInputView":
		case "AndroidTextInput":
			return "input"
		case "RCTSwitch":
		case "AndroidSwitch":
			return "switch"
		case "ActivityIndicatorView":
		case "AndroidProgressBar":
			return "spinner"
		case "RCTModalHostView":
			return "modal"
		case "RCTImageView":
			return "image"
		case "RNSVGSvgView":
		case "RNSVGSvgViewAndroid":
			return "svg"
		case "RNSVGPath":
			return "path"
		case "RCTVideo":
			return "video"
		case "ViewManagerAdapter_ExpoCamera":
			return "camera"
		default:
			return "view"
	}
}

// the views this surface draws besides the core ones, for the kit's checks of what the app registered
// a pull-to-refresh is a spinner at the top of its scroll view while it refreshes; a mouse pulls by
// dragging the list down from its top
const known = new Set(["EffectUIStickyHeader", "RNSVGSvgView", "RNSVGSvgViewAndroid", "RNSVGPath", "PullToRefreshView", "AndroidSwipeRefreshLayout", "RCTVideo", "ViewManagerAdapter_ExpoCamera"])

// ---- accessibility: the native props a screen reader reads, as ARIA ---------------------------------

const roles: Readonly<Record<string, string>> = {
	button: "button", link: "link", header: "heading", heading: "heading", image: "img", img: "img", switch: "switch",
	checkbox: "checkbox", radio: "radio", radiogroup: "radiogroup", tab: "tab", tablist: "tablist", menu: "menu",
	menuitem: "menuitem", menubar: "menubar", list: "list", listitem: "listitem", search: "search", alert: "alert",
	progressbar: "progressbar", adjustable: "slider", slider: "slider", combobox: "combobox", summary: "note",
	text: "text", toolbar: "toolbar", dialog: "dialog", grid: "grid", spinbutton: "spinbutton", timer: "timer",
}

const setAttr = (el: Element, name: string, value: string | undefined) => {
	if (value === undefined) el.removeAttribute(name)
	else if (el.getAttribute(name) !== value) el.setAttribute(name, value)
}

const describe = (el: Element, p: Props, pressable: boolean) => {
	const role = typeof p["role"] === "string" ? p["role"] : typeof p["accessibilityRole"] === "string" ? p["accessibilityRole"] : undefined
	const label = typeof p["accessibilityLabel"] === "string" ? p["accessibilityLabel"] : undefined
	// a screen reader on a phone reads a labelled pressable as a button and a labelled view by its
	// label; ARIA names only elements with a role, so they take those
	const aria = (role === undefined ? undefined : roles[role]) ?? (label === undefined ? undefined : pressable ? "button" : "group")
	setAttr(el, "role", aria)
	setAttr(el, "data-list", undefined)
	setAttr(el, "aria-level", aria === "heading" ? "2" : undefined)
	setAttr(el, "aria-label", label)
	const value = (aria === "slider" || aria === "progressbar" || aria === "spinbutton" ? p["accessibilityValue"] ?? {} : {}) as Readonly<Record<string, unknown>>
	for (const [key, name] of [["min", "aria-valuemin"], ["max", "aria-valuemax"], ["now", "aria-valuenow"], ["text", "aria-valuetext"]] as const) {
		setAttr(el, name, typeof value[key] === "number" || typeof value[key] === "string" ? String(value[key]) : undefined)
	}
	setAttr(el, "aria-description", typeof p["accessibilityHint"] === "string" ? p["accessibilityHint"] : undefined)
	setAttr(el, "data-testid", typeof p["testID"] === "string" ? p["testID"] : undefined)
	const state = (p["accessibilityState"] ?? {}) as Readonly<Record<string, unknown>>
	setAttr(el, "aria-disabled", state["disabled"] === true ? "true" : undefined)
	setAttr(el, "aria-selected", typeof state["selected"] === "boolean" && role !== undefined && /^(tab|option|row|gridcell)$/u.test(roles[role] ?? "") ? `${state["selected"]}` : undefined)
	setAttr(el, "data-selected", typeof state["selected"] === "boolean" ? `${state["selected"]}` : undefined)
	setAttr(el, "aria-checked", state["checked"] === "mixed" ? "mixed" : typeof state["checked"] === "boolean" ? `${state["checked"]}` : undefined)
	setAttr(el, "aria-expanded", typeof state["expanded"] === "boolean" ? `${state["expanded"]}` : undefined)
	setAttr(el, "aria-busy", state["busy"] === true ? "true" : undefined)
	const hidden = p["importantForAccessibility"] === "no-hide-descendants" || p["accessibilityElementsHidden"] === true
	setAttr(el, "aria-hidden", hidden ? "true" : undefined)
	setAttr(el, "aria-live", p["accessibilityLiveRegion"] === "polite" || p["accessibilityLiveRegion"] === "assertive" ? String(p["accessibilityLiveRegion"]) : undefined)
	// a pressable takes the keyboard's focus, and Enter or Space presses it; `structure` takes it out
	// again inside a hidden view
	const tabbable = pressable && !hidden && state["disabled"] !== true
	setAttr(el, "data-tabbable", tabbable ? "" : undefined)
	setAttr(el, "tabindex", tabbable ? "0" : undefined)
}

/**
 * What ARIA asks of a whole tree, which a phone's screen reader doesn't: a pressable inside a hidden
 * view stays out of the Tab order, a list's rows are its items, a tab bar's buttons are its tabs,
 * a hidden glyph in a labelled control is drawn, not written, and menu items sit in a menu.
 */
const structure = (root: Element) => {
	for (const el of root.querySelectorAll("[data-tabbable]")) setAttr(el, "tabindex", el.closest("[aria-hidden=true]") ? "-1" : "0")
	for (const el of root.querySelectorAll("input, textarea")) setAttr(el, "tabindex", el.closest("[aria-hidden=true]") ? "-1" : undefined)
	for (const el of root.querySelectorAll("[aria-hidden=true] [role=switch]")) setAttr(el, "tabindex", "-1")
	for (const list of root.querySelectorAll("[role=list], [data-list]")) {
		// a line between steps, or a view that says nothing, isn't a row
		const rows = [...list.children].filter((row) => row.getAttribute("aria-hidden") !== "true" && (row.matches("[role], [aria-label]") || row.querySelector("[role], [aria-label]") !== null || (row.textContent ?? "") !== ""))
		const plain = rows.every((row) => /^(group|listitem)?$/u.test(row.getAttribute("role") ?? ""))
		// rows that are buttons can't be list items: the list is a labelled group of them instead
		setAttr(list, "role", plain ? "list" : "group")
		setAttr(list, "data-list", plain ? undefined : "")
		if (plain) for (const row of rows) row.setAttribute("role", "listitem")
	}
	// iOS reads a tab as a button, and the tab bar around it tells VoiceOver it's one of a set of tabs
	for (const list of root.querySelectorAll("[role=tablist]")) {
		for (const tab of list.querySelectorAll("[role=button][data-selected]")) {
			if (tab.closest("[role=tablist]") !== list) continue
			tab.setAttribute("role", "tab")
			tab.setAttribute("aria-selected", tab.getAttribute("data-selected")!)
		}
	}
	// a glyph the app hides from a screen reader inside a control with its own label (an avatar's
	// initials, a file's type, a team's key) is drawn rather than written, so it isn't read as
	// part of the words the control shows
	const glyphs = new Set<Element>()
	for (const hidden of root.querySelectorAll("[aria-label] [aria-hidden=true]")) {
		for (const el of [hidden, ...hidden.querySelectorAll("*")]) {
			const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.nodeValue ?? "").join("")
			if (own.trim() !== "") glyphs.add(el)
		}
	}
	for (const el of root.querySelectorAll("[data-glyph]")) if (!glyphs.has(el)) el.removeAttribute("data-glyph")
	for (const el of glyphs) setAttr(el, "data-glyph", [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.nodeValue ?? "").join(""))
	for (const item of root.querySelectorAll("[role=menuitem]")) {
		const menu = item.parentElement
		if (menu === null || item.closest("[role=menu], [role=menubar]") !== null) continue
		if ([...menu.children].every((sibling) => /^(menuitem|separator)?$/u.test(sibling.getAttribute("role") ?? ""))) menu.setAttribute("role", "menu")
		else item.setAttribute("role", "button")
	}
}

// The platforms' spinners: iOS's eight spokes stepping round, Android's arc that grows and shrinks
// as it turns. Their motion is in the sheet below.
const spokes = `<svg viewBox="0 0 20 20" width="100%" height="100%" data-spin="ios">${
	Array.from({ length: 8 }, (_, i) => `<rect x="9" y="1.5" width="2" height="5" rx="1" fill="currentColor" opacity="${(1 - i / 9).toFixed(2)}" transform="rotate(${-i * 45} 10 10)"/>`).join("")
}</svg>`
const arc = `<svg viewBox="0 0 48 48" width="100%" height="100%" data-spin="android"><circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`
/** The spinner's color when the app gives none: iOS's gray, Android's accent. */
const spinnerTint = (os: Platform["os"]) => (os === "ios" ? "#999" : "var(--native-accent,#009688)")

const spin = (el: HTMLElement, os: Platform["os"]) => {
	if (el.firstElementChild?.getAttribute("data-spin") !== os) el.innerHTML = os === "ios" ? spokes : arc
}

// iOS's pull-to-refresh spinner, in the list's own flow above its rows while it refreshes
const refreshing = (el: HTMLElement, on: boolean, tint: unknown) => {
	setAttr(el, "data-refresh", on ? "" : undefined)
	setAttr(el, "role", on ? "progressbar" : undefined)
	setAttr(el, "aria-label", on ? "Refreshing" : undefined)
	el.style.cssText = on ? `display:flex;align-items:center;justify-content:center;height:48px;flex-shrink:0;color:${tint === undefined ? spinnerTint("ios") : argb(tint)}` : "display:none"
	if (on) spin(el, "ios")
	else el.replaceChildren()
}

const handles = (handle: NativeNode, ...events: ReadonlyArray<string>) => events.some((event) => handle.events?.handlers[event] !== undefined)

// a brush of react-native-svg: none, the view's `color`, or a color
const brush = (value: unknown) => {
	const b = value as { readonly type?: number; readonly payload?: unknown } | null | undefined
	return b == null ? "none" : b.type === 2 ? "currentColor" : b.type === 0 ? String(b.payload) : "none"
}
const caps = ["butt", "round", "square"]
const joins = ["miter", "round", "bevel"]

const pointerEventsOf = (p: Props) => {
	const v = p["pointerEvents"]
	return v === "none" ? ";pointer-events:none" : v === "box-none" ? ";pointer-events:none" : ""
}

/**
 * The page's styles the inline ones can't say: placeholders, focus rings, children of a `box-none` view.
 * A scroll view keeps its content's z-index inside it, as on a device: a list's pinned heading
 * stays under a button floating over the list.
 */
const sheet = `
[data-native-surface] { outline: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
[data-native-surface] [data-selectable] { user-select: text; -webkit-user-select: text; }
[data-native-surface] [data-box-none] > * { pointer-events: auto; }
[data-native-surface] input::placeholder, [data-native-surface] textarea::placeholder { color: var(--placeholder, GrayText); opacity: 1; }
[data-native-surface] [tabindex]:focus-visible, [data-native-surface] [role=switch]:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
[data-native-surface] [data-scroll] { scrollbar-width: none; overscroll-behavior: contain; isolation: isolate; }
[data-native-surface] [data-scroll]::-webkit-scrollbar { display: none; }
[data-native-surface] [data-paging] > * > * { scroll-snap-align: start; }
[data-native-surface] [data-refresh] > svg { width: 20px; height: 20px; }
[data-native-surface] [data-glyph] { visibility: hidden; position: relative; }
[data-native-surface] [data-glyph]::before { content: attr(data-glyph); visibility: visible; position: absolute; inset: 0; }
[data-native-surface] [data-spin=ios] { animation: native-spin .8s steps(8) infinite; }
[data-native-surface] [data-spin=android] { animation: native-spin 1.4s linear infinite; }
[data-native-surface] [data-spin=android] circle { stroke-dasharray: 1 150; animation: native-arc 1.4s ease-in-out infinite; }
[data-native-surface] [data-stopped] > svg, [data-native-surface] [data-stopped] circle { animation-play-state: paused; }
@keyframes native-spin { to { transform: rotate(1turn); } }
@keyframes native-arc { 0% { stroke-dasharray: 1 150; stroke-dashoffset: 0; } 50% { stroke-dasharray: 90 150; stroke-dashoffset: -35; } 100% { stroke-dasharray: 90 150; stroke-dashoffset: -124; } }
@keyframes native-slide { from { transform: translateY(100%); } }
/* a mouse or trackpad gets the edge drawn below (bounce or stretch); a finger gets the browser's own */
@media (pointer: fine) { [data-native-surface] [data-scroll] { overscroll-behavior: none; } }
/* the platform's switch takes a press a little above and below its track, as tall as a finger's target */
[data-native-surface] [data-switch]::before { content: ""; position: absolute; inset-inline: 0; top: min(0px, calc(50% - 22px)); bottom: min(0px, calc(50% - 22px)); }
/* iOS's switch thumb widens under the finger; Android's grows a halo */
[data-native-surface] [data-switch=ios]:active:not([aria-disabled]) > * { width: 33px !important; }
[data-native-surface] [data-switch=ios][aria-checked=true]:active:not([aria-disabled]) > * { transform: translateX(14px) !important; }
[data-native-surface] [data-switch=android]:active:not([aria-disabled]) > [data-thumb] { box-shadow: 0 0 0 10px rgba(127,127,127,.2), 0 1px 3px rgba(0,0,0,.4) !important; }
/* Android's pull-to-refresh: a disc that follows the finger down over the list, its arc turning */
[data-native-surface] [data-swipe-refresh]::before, [data-native-surface] [data-swipe-refresh]::after { content: ""; position: absolute; z-index: 5; inset-inline-start: 50%; border-radius: 50%; pointer-events: none; transform: translateY(var(--pull, -48px)) rotate(var(--turn, 0deg)); }
[data-native-surface] [data-swipe-refresh]::before { top: 0; width: 40px; height: 40px; margin-inline-start: -20px; background: var(--disc, var(--native-disc, #fff)); box-shadow: 0 1px 3px rgba(0,0,0,.3), 0 1px 1px rgba(0,0,0,.14); }
[data-native-surface] [data-swipe-refresh]::after { top: 10px; width: 20px; height: 20px; margin-inline-start: -10px; box-sizing: border-box; border: 2.5px solid var(--ring, var(--native-accent, #009688)); border-inline-end-color: transparent; }
[data-native-surface] [data-swipe-refresh]:not([data-refreshing], [data-pulling])::before, [data-native-surface] [data-swipe-refresh]:not([data-refreshing], [data-pulling])::after { opacity: 0; }
[data-native-surface] [data-swipe-refresh][data-refreshing] { --pull: 16px; }
[data-native-surface] [data-swipe-refresh][data-refreshing]::after { animation: native-ring 1s linear infinite; }
@keyframes native-ring { from { transform: translateY(var(--pull)) rotate(0turn); } to { transform: translateY(var(--pull)) rotate(1turn); } }
/* Android's ripple, from the touch outward, over the view that asked for one */
[data-native-ripple] { position: absolute; pointer-events: none; overflow: hidden; }
[data-native-ripple][data-borderless] { overflow: visible; }
[data-native-ripple] > span { position: absolute; border-radius: 50%; transform: scale(0); animation: native-ripple .3s cubic-bezier(.2,0,0,1) forwards; }
[data-native-ripple][data-up] { opacity: 0; transition: opacity .15s linear .1s; }
@keyframes native-ripple { to { transform: scale(1); } }
@keyframes native-fade { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
	[data-native-surface] [data-modal] { animation: none !important; }
	[data-native-ripple] > span { animation: none; transform: none; }
}
`

let styled = false
const style = () => {
	if (styled) return
	styled = true
	const el = document.createElement("style")
	el.textContent = sheet
	document.head.append(el)
}

export interface Surface {
	/** The renderer the native host drives: give it to `NativeHost.make`. */
	readonly ui: UIManager
	/** Shows a view's animated styles over its own, as CSS; none gives it its own back. */
	readonly animate: (tag: number, css: Readonly<Record<string, string>> | undefined) => void
	/** Hears each scroll, with its view and the platform's payload, for the values it drives. */
	readonly onScroll: (listener: (tag: number, payload: Readonly<Record<string, unknown>>) => void) => void
	/** Removes every listener; the elements go with the node they're in. */
	readonly dispose: () => void
}

/**
 * Makes `root` a surface for one native app. `root` should be positioned and clip its content: a
 * modal covers it, as one covers the screen.
 */
export const makeSurface = (root: HTMLElement, platform: Platform): Surface => {
	const { os, insets } = platform
	style()
	root.setAttribute("data-native-surface", "")
	// takes the keyboard when a press lands on a view that doesn't, so Escape reaches the surface
	if (!root.hasAttribute("tabindex")) root.tabIndex = -1
	// a modal is fixed to the surface, not the page
	root.style.contain = "layout paint"
	;(globalThis as { __nativeComponentRegistry__hasComponent?: (name: string) => boolean }).__nativeComponentRegistry__hasComponent ??= (name) => known.has(name)

	const entries = new Map<number, Entry>()
	const byNode = new WeakMap<Node, Entry>()
	const laidOut = new Set<Entry>()
	const safeAreas = new Set<Entry>()
	let send: (handle: NativeNode, type: string, payload: unknown) => void = () => {}
	const emit = (e: Entry, type: string, payload: object) => send(e.handle, type, { target: e.tag, ...payload })

	// the camera view plays the browser's camera; a refusal is the view's mount error, as on a phone
	const startCamera = (e: Entry, video: HTMLVideoElement) => {
		video.muted = true
		video.playsInline = true
		video.autoplay = true
		const media = navigator.mediaDevices?.getUserMedia
		if (media === undefined) return void queueMicrotask(() => emit(e, "topMountError", { message: "No camera" }))
		void navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false }).then(
			(stream) => (video.isConnected || entries.get(e.tag) === e ? (video.srcObject = stream) : stream.getTracks().forEach((track) => track.stop())),
			(error: unknown) => emit(e, "topMountError", { message: error instanceof Error ? error.message : String(error) }),
		)
	}
	const stopCamera = (video: HTMLVideoElement) => {
		const stream = video.srcObject as MediaStream | null
		stream?.getTracks().forEach((track) => track.stop())
		video.srcObject = null
	}

	// ---- drawing ---------------------------------------------------------------------------------

	const make = (s: Shadow): Entry => {
		const kind = kindOf(s.viewName)
		const node =
			kind === "raw"
				? document.createTextNode("")
				: kind === "svg" || kind === "path"
				? document.createElementNS(svgNs, kind)
				: kind === "input"
				? document.createElement(s.props["multiline"] === true ? "textarea" : "input")
				: kind === "video" || kind === "camera"
				? document.createElement("video")
				: document.createElement(kind === "span" ? "span" : "div")
		const e: Entry = { tag: s.tag, kind, node, handle: s.handle, viewName: s.viewName, shadow: undefined }
		if (kind === "input") listenInput(e, node as HTMLInputElement)
		if (kind === "switch") {
			listenSwitch(e, node as HTMLElement)
			;(node as HTMLElement).setAttribute("data-switch", os)
		}
		if (kind === "scroll") (node as HTMLElement).setAttribute("data-scroll", "")
		if (kind === "camera") startCamera(e, node as HTMLVideoElement)
		if (kind === "modal") (node as HTMLElement).setAttribute("data-modal", "")
		entries.set(s.tag, e)
		byNode.set(node, e)
		return e
	}

	// larger text, as a phone draws it: a text's size and line height grow unless it opts out
	const fontScale = platform.fontScale ?? 1
	const sized = (p: Props, block: boolean): Props => {
		if (fontScale === 1 || p["allowFontScaling"] === false) return p
		// a text may cap how far it grows, as a tab bar's labels do
		const cap = typeof p["maxFontSizeMultiplier"] === "number" && p["maxFontSizeMultiplier"] >= 1 ? p["maxFontSizeMultiplier"] : Infinity
		const by = Math.min(fontScale, cap)
		const size = typeof p["fontSize"] === "number" ? p["fontSize"] : block ? 14 : undefined
		return {
			...p,
			...(size === undefined ? {} : { fontSize: size * by }),
			...(typeof p["lineHeight"] === "number" ? { lineHeight: p["lineHeight"] * by } : {}),
		}
	}
	const paint = (e: Entry, p: Props) => {
		const node = e.node
		if (e.kind === "raw") {
			const text = String(p["text"] ?? "")
			if ((node as Text).data !== text) (node as Text).data = text
			return
		}
		const el = node as HTMLElement
		const hidden = p["display"] === "none" ? ";display:none" : ""
		const pressable = handles(e.handle, "press", "pressIn", "click")
		switch (e.kind) {
			case "text":
				el.style.cssText = `${textBlock};${css(sized(p, true), false, true)}${lines(p)}${pointerEventsOf(p)}${hidden}`
				break
			case "span":
				el.style.cssText = css(sized(p, false), false, true)
				break
			case "scroll": {
				const across = p["horizontal"] === true
				// a paging scroll stops on a page, as a phone's does
				const paging = p["pagingEnabled"] === true ? `;scroll-snap-type:${across ? "x" : "y"} mandatory` : ""
				setAttr(el, "data-paging", p["pagingEnabled"] === true ? "" : undefined)
				el.style.cssText = `${css(p, true, true)};overflow-x:${across ? "auto" : "hidden"};overflow-y:${across ? "hidden" : "auto"}${paging}${hidden}`
				break
			}
			case "input":
				paintInput(e, el as HTMLInputElement, p)
				break
			case "switch":
				paintSwitch(e, el, p)
				break
			case "spinner": {
				// stopped, Android's hides; iOS's too unless told to stay
				const stopped = p["animating"] === false
				const shown = !stopped || (os === "ios" && p["hidesWhenStopped"] === false)
				el.style.cssText = `${css(p, true, true)};color:${p["color"] === undefined ? spinnerTint(os) : argb(p["color"])}${shown ? "" : ";visibility:hidden"}${hidden}`
				setAttr(el, "data-stopped", stopped ? "" : undefined)
				spin(el, os)
				break
			}
			case "modal": {
				// a sheet rises on each platform's own curve
				const slide = os === "ios" ? ".4s cubic-bezier(.32,.72,0,1)" : ".3s cubic-bezier(.05,.7,.1,1)"
				const animation = p["animationType"] === "slide" ? `;animation:native-slide ${slide}` : p["animationType"] === "fade" ? ";animation:native-fade .2s ease-out" : ""
				const backdrop = p["transparent"] === true ? "" : ";background:var(--native-canvas)"
				el.style.cssText = `position:fixed;inset:0;z-index:10;display:${p["visible"] === false ? "none" : "flex"};flex-direction:column${backdrop}${animation}`
				setAttr(el, "data-modal", "")
				break
			}
			case "image": {
				const source = (Array.isArray(p["source"]) ? p["source"][0] : p["source"]) as { readonly uri?: string } | undefined
				const fit = p["resizeMode"] === "contain" ? "contain" : p["resizeMode"] === "stretch" ? "100% 100%" : p["resizeMode"] === "center" ? "auto" : "cover"
				const picture = typeof source?.uri === "string" && source.uri !== "" ? `url(${JSON.stringify(source.uri)}) center/${fit} no-repeat,` : ""
				el.style.cssText = `${css(p, true, true)};background:${picture}${pictureTint}${hidden}`
				break
			}
			case "video": {
				// react-native-video's view: the browser's player, with its controls
				const video = el as HTMLVideoElement
				const uri = (p["src"] as { readonly uri?: string } | undefined)?.uri ?? ""
				if (video.getAttribute("src") !== uri) video.setAttribute("src", uri)
				video.controls = p["controls"] === true
				video.playsInline = true
				video.muted = p["muted"] === true
				video.loop = p["repeat"] === true
				el.style.cssText = `${css(p, true, true)};object-fit:${p["resizeMode"] === "cover" ? "cover" : "contain"};background:#000${hidden}`
				if (p["paused"] === false && video.paused) void video.play().catch(() => {})
				if (p["paused"] === true && !video.paused) video.pause()
				break
			}
			case "camera": {
				// expo-camera's view: the browser's camera, mirrored when the phone's front camera would be
				el.style.cssText = `${css(p, true, true)};object-fit:cover;background:#000${p["mirror"] === true ? ";transform:scaleX(-1)" : ""}${hidden}`
				break
			}
			case "svg": {
				const w = Number(p["vbWidth"] ?? p["bbWidth"] ?? 24)
				const h = Number(p["vbHeight"] ?? p["bbHeight"] ?? w)
				setAttr(el, "viewBox", `${Number(p["minX"] ?? 0)} ${Number(p["minY"] ?? 0)} ${w} ${h}`)
				setAttr(el, "preserveAspectRatio", p["meetOrSlice"] === 1 ? "xMidYMid slice" : undefined)
				el.style.cssText = `${css(p, false, true)};flex-shrink:0;display:block;overflow:visible${hidden}`
				break
			}
			case "path": {
				setAttr(el, "d", String(p["d"] ?? ""))
				setAttr(el, "fill", brush(p["fill"]))
				setAttr(el, "stroke", brush(p["stroke"]))
				setAttr(el, "stroke-width", String(p["strokeWidth"] ?? 1))
				setAttr(el, "stroke-linecap", caps[Number(p["strokeLinecap"] ?? 0)])
				setAttr(el, "stroke-linejoin", joins[Number(p["strokeLinejoin"] ?? 0)])
				setAttr(el, "fill-opacity", p["fillOpacity"] === undefined ? undefined : String(p["fillOpacity"]))
				setAttr(el, "stroke-opacity", p["strokeOpacity"] === undefined ? undefined : String(p["strokeOpacity"]))
				setAttr(el, "stroke-dasharray", Array.isArray(p["strokeDasharray"]) ? p["strokeDasharray"].join(" ") : undefined)
				return
			}
			default: {
				if (e.viewName === "PullToRefreshView") {
					refreshing(el, p["refreshing"] === true, p["tintColor"])
					return
				}
				const sticky = e.viewName === "EffectUIStickyHeader" ? ";position:sticky;top:0" : ""
				// a safe area's own padding is the screen's insets where it meets them, as on a device
				const pad = e.viewName === "RCTSafeAreaView" ? `;${e.pad ?? "padding:0"}` : ""
				el.style.cssText = `${css(p, true, true)}${sticky}${pad}${pointerEventsOf(p)}${hidden}`
				if (e.viewName === "RCTSafeAreaView") safeAreas.add(e)
				if (e.viewName === "AndroidSwipeRefreshLayout") {
					setAttr(el, "data-swipe-refresh", "")
					setAttr(el, "data-refreshing", p["refreshing"] === true ? "" : undefined)
					const colors = p["colors"]
					if (Array.isArray(colors) && colors.length > 0) el.style.setProperty("--ring", argb(colors[0]))
					if (p["progressBackgroundColor"] !== undefined) el.style.setProperty("--disc", argb(p["progressBackgroundColor"]))
				}
			}
		}
		if (pressable) el.style.cursor = "pointer"
		setAttr(el, "data-box-none", p["pointerEvents"] === "box-none" ? "" : undefined)
		setAttr(el, "data-selectable", p["selectable"] === true ? "" : undefined)
		if (e.kind !== "input" && e.kind !== "switch") describe(el, p, pressable)
		if (p["onLayout"] === true) {
			if (!laidOut.has(e)) resized.observe(el)
			laidOut.add(e)
		} else if (laidOut.delete(e)) resized.unobserve(el)
		if (p["onPan"] === true) panned.add(e)
		else panned.delete(e)
	}

	// A view that pans takes the finger from the page; inside a list it leaves the page the list's
	// own direction, so a row that swipes sideways still scrolls the list on a touch screen.
	const panned = new Set<Entry>()
	const touchActions = () => {
		for (const e of panned) {
			const scroller = (e.node as HTMLElement).parentElement?.closest<HTMLElement>("[data-scroll]")
			;(e.node as HTMLElement).style.touchAction = scroller === null || scroller === undefined ? "none" : scroller.style.overflowX === "auto" ? "pan-x" : "pan-y"
		}
	}

	// the views a commit takes off the surface, which are forgotten unless it puts them back
	let removed: Array<Node> = []

	const drop = (parent: Node, node: ChildNode) => {
		const next = node.nextSibling
		parent.removeChild(node)
		removed.push(node)
		return next
	}

	// Only views that change place move: a view leaving first takes nothing with it, since moving a
	// list in the page starts it again at the top, where a phone keeps its place.
	const place = (parent: Node, kids: ReadonlyArray<Node>) => {
		const staying = new Set(kids)
		let at = parent.firstChild
		for (const kid of kids) {
			while (at !== null && at !== kid && !staying.has(at)) at = drop(parent, at)
			if (kid === at) at = at.nextSibling
			else parent.insertBefore(kid, at)
		}
		while (at !== null) at = drop(parent, at)
	}

	// Two texts side by side on a phone are two words: a screen reader, or a voice command, reads the
	// page's text with a space between them. A view lays out as flex, where a space draws nothing.
	const spaced = (view: Node) => {
		for (let child = view.firstChild; child !== null; child = child.nextSibling) {
			if (child.nodeType === Node.ELEMENT_NODE && child.previousSibling?.nodeType === Node.ELEMENT_NODE) view.insertBefore(document.createTextNode(" "), child)
		}
	}

	// A modal is a window of its own on a device: over the whole screen, tab bar and all, whatever
	// view holds it. Here it's drawn in a layer at the surface's top, and a mark stands in its place.
	const modals = document.createElement("div")
	modals.style.display = "contents"
	const marks = new Map<Entry, Comment>()
	const placed = (e: Entry): Node => {
		if (e.kind !== "modal") return e.node
		let mark = marks.get(e)
		if (mark === undefined) {
			mark = document.createComment("modal")
			marks.set(e, mark)
		}
		if (e.node.parentNode !== modals) modals.append(e.node)
		return mark
	}
	// a modal whose mark left the surface goes with it
	const closeModals = () => {
		for (const [e, mark] of marks) {
			if (mark.isConnected) continue
			marks.delete(e)
			e.node.remove()
			forget(e.node)
		}
	}

	const sync = (s: Shadow): Entry => {
		let e = entries.get(s.tag)
		if (e === undefined) e = make(s)
		else if (e.kind === "input" && (e.node instanceof HTMLTextAreaElement) !== (s.props["multiline"] === true)) e = swap(e, s)
		if (e.shadow === s) return e
		const was = e.shadow
		if (was?.props !== s.props) {
			paint(e, s.props)
			overlay(e)
		}
		// a switch and a spinner draw their own insides, and a text field holds no views
		if (was?.children !== s.children && e.kind !== "switch" && e.kind !== "input" && e.kind !== "spinner" && e.viewName !== "PullToRefreshView") {
			place(e.node, s.children.map((child) => placed(sync(child))))
			if (e.kind === "view") spaced(e.node)
		}
		e.shadow = s
		return e
	}

	// a text field that becomes multiline, or stops being, is a new element with the same text
	const swap = (e: Entry, s: Shadow): Entry => {
		const old = e.node as HTMLInputElement
		entries.delete(e.tag)
		const next = make(s)
		;(next.node as HTMLInputElement).value = old.value
		next.edits = e.edits ?? 0
		old.replaceWith(next.node)
		return next
	}

	const forget = (node: Node) => {
		const e = byNode.get(node)
		if (e?.kind === "camera") stopCamera(node as HTMLVideoElement)
		if (e !== undefined && entries.get(e.tag) === e) {
			entries.delete(e.tag)
			laidOut.delete(e)
			panned.delete(e)
			safeAreas.delete(e)
		}
		for (let child = node.firstChild; child !== null; child = child.nextSibling) forget(child)
	}

	// ---- sizes: `layout` events for the views that listen ------------------------------------------

	// each safe area's padding: the screen's insets, as far as it reaches into them
	const inset = () => {
		if (safeAreas.size === 0) return
		const { by, rect: at } = scale()
		for (const e of safeAreas) {
			const el = e.node as HTMLElement
			if (!el.isConnected) continue
			const rect = el.getBoundingClientRect()
			// inside a modal, against the modal's own box: it fills the screen once it has slid in, and a
			// sheet measured while it slides keeps the padding it will have, not the keyboard-tall gap below
			const screen = el.closest("[data-modal]")?.getBoundingClientRect() ?? at
			const top = Math.max(0, insets.top - (rect.top - screen.top) / by)
			const bottom = Math.max(0, insets.bottom - (screen.bottom - rect.bottom) / by)
			const pad = `padding:${Math.round(top)}px 0 ${Math.round(bottom)}px`
			if (pad === e.pad) continue
			e.pad = pad
			el.style.padding = `${Math.round(top)}px 0 ${Math.round(bottom)}px`
		}
	}

	let measuring = false
	const measure = () => {
		measuring = false
		inset()
		for (const e of laidOut) {
			const el = e.node as HTMLElement
			if (!el.isConnected) continue
			const layout = { x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }
			const key = `${layout.x},${layout.y},${layout.width},${layout.height}`
			if (key === e.layout) continue
			e.layout = key
			emit(e, "topLayout", { layout })
		}
	}
	const remeasure = () => {
		if (measuring) return
		measuring = true
		requestAnimationFrame(measure)
	}
	const resized = new ResizeObserver(remeasure)
	resized.observe(root)

	// ---- what the host calls -------------------------------------------------------------------------

	const scale = () => {
		const rect = root.getBoundingClientRect()
		return { rect, by: root.offsetWidth === 0 ? 1 : rect.width / root.offsetWidth }
	}

	/** Where a node is on the phone's screen, and its size, in the phone's points. */
	const boundsOf = (node: unknown): [x: number, y: number, width: number, height: number] | undefined => {
		const e = entries.get((node as Shadow).tag)
		if (e === undefined || e.kind === "raw" || !e.node.isConnected) return undefined
		const { by, rect: at } = scale()
		const rect = (e.node as Element).getBoundingClientRect()
		return [(rect.left - at.left) / by, (rect.top - at.top) / by, rect.width / by, rect.height / by]
	}

	const ui: UIManager = {
		createNode: (tag, viewName, _rootTag, props, handle) => ({ tag, viewName, props: { ...props }, children: [], handle: handle as NativeNode }) satisfies Shadow,
		cloneNodeWithNewProps: (node, props) => ({ ...(node as Shadow), props: merge((node as Shadow).props, props) }),
		cloneNodeWithNewChildren: (node) => ({ ...(node as Shadow), children: [] }),
		cloneNodeWithNewChildrenAndProps: (node, props) => ({ ...(node as Shadow), props: merge((node as Shadow).props, props), children: [] }),
		appendChild: (parent, child) => {
			;(parent as Shadow).children.push(child as Shadow)
			return parent
		},
		createChildSet: () => [],
		appendChildToSet: (set, child) => {
			;(set as Array<Shadow>).push(child as Shadow)
		},
		completeRoot: (_rootTag, set) => {
			removed = []
			place(root, [...(set as Array<Shadow>).map((s) => placed(sync(s))), modals])
			for (const node of removed) if (!root.contains(node)) forget(node)
			removed = []
			closeModals()
			inset()
			touchActions()
			structure(root)
			remeasure()
		},
		registerEventHandler: (handler) => {
			send = handler as typeof send
		},
		dispatchCommand: (node, command, args) => run((node as Shadow).tag, command, args),
		getBoundingClientRect: boundsOf,
		measure: (node, callback) => {
			const bounds = boundsOf(node)
			// the phone's root is where its page starts, so a node's place on both is the same
			if (bounds !== undefined) callback(...bounds, bounds[0], bounds[1])
		},
		sendAccessibilityEvent: (node, type) => {
			const el = entries.get((node as Shadow).tag)?.node
			if (type === "focus" && el instanceof HTMLElement) {
				if (!el.hasAttribute("tabindex")) el.tabIndex = -1
				el.focus({ preventScroll: true })
			}
		},
		setIsJSResponder: (_node, is) => {
			responder = is
		},
		configureNextLayoutAnimation: () => {},
	}

	// ---- commands ----------------------------------------------------------------------------------

	const run = (tag: number, command: string, args: ReadonlyArray<unknown>) => {
		const e = entries.get(tag)
		if (e === undefined) return
		const el = e.node as HTMLElement
		switch (command) {
			case "focus":
				el.focus({ preventScroll: true })
				return
			case "blur":
				el.blur()
				return
			case "setTextAndSelection": {
				const input = el as HTMLInputElement
				const [, text, start, end] = args as [number, string | null, number, number]
				if (typeof text === "string" && input.value !== text) input.value = text
				if (typeof start === "number" && start >= 0 && document.activeElement === input) input.setSelectionRange(start, Math.max(start, end ?? start))
				resizeInput(e, input)
				return
			}
			case "scrollTo": {
				const [x, y, animated] = args as [number, number, boolean | undefined]
				el.scrollTo({ left: x, top: y, behavior: animated === false || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })
				return
			}
			case "scrollToEnd": {
				const [animated] = args as [boolean | undefined]
				const across = e.shadow?.props["horizontal"] === true
				el.scrollTo({ left: across ? el.scrollWidth : 0, top: across ? 0 : el.scrollHeight, behavior: animated === false || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })
				return
			}
			case "setValue":
			case "setNativeValue":
				e.on = args[0] === true
				drawSwitch(e, el, e.shadow?.props ?? {})
				return
		}
	}

	// ---- text fields -------------------------------------------------------------------------------

	const inputModes: Readonly<Record<string, string>> = {
		"number-pad": "numeric", "decimal-pad": "decimal", numeric: "decimal", "email-address": "email", "phone-pad": "tel", url: "url", "web-search": "search",
	}

	const paintInput = (e: Entry, el: HTMLInputElement, p: Props) => {
		const caret = p["cursorColor"] ?? p["selectionColor"]
		el.style.cssText = `font:inherit;font-family:${sans};border:0 solid;padding:0;margin:0;outline:none;resize:none;appearance:none;background:transparent;color:inherit;${css(sized(p, true), true, true)};caret-color:${caret === undefined ? (os === "ios" ? "#007aff" : "var(--native-accent,#009688)") : argb(caret)};--placeholder:${p["placeholderTextColor"] === undefined ? "GrayText" : argb(p["placeholderTextColor"])}`
		if (el.tagName === "INPUT") el.type = p["secureTextEntry"] === true ? "password" : "text"
		setAttr(el, "placeholder", typeof p["placeholder"] === "string" ? p["placeholder"] : undefined)
		setAttr(el, "inputmode", inputModes[String(p["keyboardType"])])
		setAttr(el, "enterkeyhint", typeof p["returnKeyType"] === "string" && /^(done|go|next|previous|search|send)$/u.test(p["returnKeyType"]) ? p["returnKeyType"] : undefined)
		setAttr(el, "autocapitalize", typeof p["autoCapitalize"] === "string" ? (p["autoCapitalize"] === "none" ? "off" : p["autoCapitalize"]) : undefined)
		setAttr(el, "spellcheck", p["autoCorrect"] === false ? "false" : undefined)
		setAttr(el, "maxlength", typeof p["maxLength"] === "number" ? String(p["maxLength"]) : undefined)
		setAttr(el, "aria-label", typeof p["accessibilityLabel"] === "string" ? p["accessibilityLabel"] : undefined)
		setAttr(el, "data-testid", typeof p["testID"] === "string" ? p["testID"] : undefined)
		el.readOnly = p["editable"] === false
		// a multiline field grows with its text, as the platform's does, up to its max height
		if (el instanceof HTMLTextAreaElement) {
			el.rows = 1
			el.style.setProperty("field-sizing", "content")
		}
		// a one-line field that nothing stretches is as wide as its text, as the platform's is, within its row
		else if (fitsText(p)) {
			el.style.setProperty("field-sizing", "content")
			if (p["maxWidth"] === undefined) el.style.setProperty("max-width", "100%")
		}
		// the field keeps what the reader types; only text the host sends anew replaces it
		const text = p["text"]
		if (typeof text === "string" && text !== e.shadow?.props["text"] && el.value !== text) el.value = text
		if (el.tagName === "INPUT" && fitsText(p)) fitSize(el)
		if (p["autoFocus"] === true && e.shadow === undefined) queueMicrotask(() => el.focus({ preventScroll: true }))
		if (p["multiline"] === true) resizeInput(e, el)
	}

	const fitsText = (p: Props) => ["width", "flex", "flexGrow", "flexBasis", "alignSelf", "position"].every((k) => p[k] === undefined)
	// where the browser can't size a field to its content, its width in characters stands in
	const fitSize = (el: HTMLInputElement) => {
		if (!CSS.supports("field-sizing", "content")) el.size = Math.max(4, (el.value || el.placeholder).length)
	}

	// a multiline field reports the size its text needs, which a growing composer follows
	const resizeInput = (e: Entry, el: HTMLInputElement) => {
		if (e.shadow?.props["onContentSizeChange"] !== true || !(el instanceof HTMLTextAreaElement)) return
		const before = el.style.height
		el.style.height = "0px"
		const height = el.scrollHeight
		el.style.height = before
		emit(e, "topContentSizeChange", { contentSize: { width: el.clientWidth, height } })
	}

	const listenInput = (e: Entry, el: HTMLInputElement) => {
		e.edits = 0
		el.addEventListener("input", () => {
			e.edits = (e.edits ?? 0) + 1
			emit(e, "topChange", { text: el.value, eventCount: e.edits })
			resizeInput(e, el)
			if (el instanceof HTMLInputElement && fitsText(e.shadow?.props ?? {})) fitSize(el)
		})
		el.addEventListener("focus", () => emit(e, "topFocus", {}))
		el.addEventListener("blur", () => {
			emit(e, "topBlur", {})
			emit(e, "topEndEditing", { text: el.value })
		})
		el.addEventListener("keydown", (event) => {
			const p = e.shadow?.props ?? {}
			if (p["onKeyPress"] === true) emit(e, "topKeyPress", { key: event.key === "Enter" ? "Enter" : event.key })
			if (event.key !== "Enter" || event.isComposing || event.shiftKey) return
			const multiline = el instanceof HTMLTextAreaElement
			const behavior = p["submitBehavior"] ?? (multiline ? "newline" : "blurAndSubmit")
			if (behavior === "newline") return
			event.preventDefault()
			emit(e, "topSubmitEditing", { text: el.value })
			if (behavior === "blurAndSubmit") el.blur()
		})
		const selected = () => {
			if (e.shadow?.props["onSelectionChange"] !== true) return
			emit(e, "topSelectionChange", { selection: { start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 } })
		}
		el.addEventListener("select", selected)
		el.addEventListener("keyup", selected)
		el.addEventListener("pointerup", selected)
		el.addEventListener("input", selected)
	}

	// ---- switches ----------------------------------------------------------------------------------

	// iOS sends `value` and `disabled`, Android `on` and `enabled`
	const isOn = (p: Props) => p["value"] === true || p["on"] === true
	const isOff = (p: Props) => p["disabled"] === true || p["enabled"] === false

	const drawSwitch = (e: Entry, el: HTMLElement, p: Props) => {
		const on = e.on ?? isOn(p)
		const off = isOff(p)
		const thumb = (el.firstElementChild ?? el.appendChild(document.createElement("div"))) as HTMLElement
		const color = (c: unknown) => (c === undefined ? undefined : argb(c))
		if (os === "ios") {
			const track = on ? (color(p["onTintColor"]) ?? "var(--native-switch-on,#34c759)") : (color(p["tintColor"]) ?? "var(--native-switch-off,rgba(120,120,128,.16))")
			el.style.cssText = `width:51px;height:31px;border-radius:16px;flex-shrink:0;position:relative;cursor:pointer;transition:background-color .2s;background:${track}${off ? ";opacity:.5;cursor:default" : ""}`
			thumb.style.cssText = `position:absolute;top:2px;inset-inline-start:2px;width:27px;height:27px;border-radius:14px;background:${color(p["thumbTintColor"]) ?? "#fff"};box-shadow:0 2px 6px rgba(0,0,0,.2);transition:transform .25s cubic-bezier(.2,.8,.2,1),width .2s cubic-bezier(.2,.8,.2,1);transform:translateX(${on ? 20 : 0}px)`
		} else {
			// a thin track under a round thumb that overhangs it, both in the accent when on
			const track = on ? (color(p["trackColorForTrue"]) ?? "color-mix(in srgb,var(--native-accent,#009688) 50%,transparent)") : (color(p["trackColorForFalse"]) ?? "var(--native-switch-off,rgba(0,0,0,.38))")
			const knob = color(p["thumbTintColor"]) ?? (on ? "var(--native-accent,#009688)" : "var(--native-thumb,#fafafa)")
			el.style.cssText = `width:48px;height:28px;flex-shrink:0;position:relative;cursor:pointer${off ? ";opacity:.38;cursor:default" : ""}`
			const bar = (el.lastElementChild !== thumb ? el.lastElementChild : el.appendChild(document.createElement("div"))) as HTMLElement
			bar.style.cssText = `position:absolute;top:7px;inset-inline-start:7px;width:34px;height:14px;border-radius:7px;background:${track};transition:background-color .15s`
			thumb.setAttribute("data-thumb", "")
			thumb.style.cssText = `position:absolute;z-index:1;top:4px;inset-inline-start:4px;width:20px;height:20px;border-radius:10px;background:${knob};box-shadow:0 1px 3px rgba(0,0,0,.4);transition:transform .15s cubic-bezier(.4,0,.2,1),background-color .15s,box-shadow .15s;transform:translateX(${on ? 20 : 0}px)`
		}
		el.setAttribute("role", "switch")
		el.setAttribute("aria-checked", `${on}`)
		setAttr(el, "aria-label", typeof p["accessibilityLabel"] === "string" ? p["accessibilityLabel"] : undefined)
		setAttr(el, "aria-disabled", off ? "true" : undefined)
		setAttr(el, "data-testid", typeof p["testID"] === "string" ? p["testID"] : undefined)
		el.tabIndex = off ? -1 : 0
	}

	const paintSwitch = (e: Entry, el: HTMLElement, p: Props) => {
		e.on = isOn(p)
		drawSwitch(e, el, p)
	}

	const listenSwitch = (e: Entry, el: HTMLElement) => {
		const flip = () => {
			const p = e.shadow?.props ?? {}
			if (isOff(p)) return
			// shown at once, as the platform's control moves under the finger; the host sets it back if the app says no
			e.on = !(e.on ?? isOn(p))
			drawSwitch(e, el, p)
			emit(e, "topChange", { value: e.on })
		}
		// the platform's control takes its own touches
		el.addEventListener("pointerdown", (event) => event.stopPropagation())
		el.addEventListener("click", flip)
		el.addEventListener("keydown", (event) => {
			if (event.key !== " " && event.key !== "Enter") return
			event.preventDefault()
			flip()
		})
	}

	// ---- touches -----------------------------------------------------------------------------------

	const entryAt = (target: EventTarget | null): Entry | undefined => {
		for (let n = target as Node | null; n !== null && n !== root; n = n.parentNode) {
			const e = byNode.get(n)
			if (e !== undefined && e.kind !== "raw" && e.kind !== "path") return e
		}
		return undefined
	}

	let down: { readonly e: Entry; readonly id: number; readonly x: number; readonly y: number; readonly mouse: boolean } | undefined
	// whether a view that pans holds the touch, which a scroll view then leaves alone
	let responder = false
	// a scroll view a mouse drags, as a finger would; a touch screen's own scrolling needs no help
	// `over`: how far past its edge the content is pulled, positive past the start
	let drag: { readonly e: Entry; readonly el: HTMLElement; readonly across: boolean; x: number; y: number; t: number; v: number; over: number } | undefined

	// A list dragged down from its top: how far, and the refresh control it fires past the threshold.
	// iOS's control sits in the list, which follows the finger; Android's wraps the list, and its disc
	// comes down over it.
	let pull: { readonly el: HTMLElement; readonly control: Entry; readonly y: number; by: number } | undefined
	const PULL = 64
	const pullFor = (from: HTMLElement, dx: number, dy: number) => {
		if (dy < 10 || Math.abs(dx) > dy) return undefined
		for (let el: HTMLElement | null = from; el !== null && el !== root; el = el.parentElement) {
			if (!el.hasAttribute("data-scroll") || el.style.overflowX === "auto") continue
			if (el.scrollTop > 0) return undefined
			const wrap = el.parentElement === null ? undefined : byNode.get(el.parentElement)
			const control = wrap?.viewName === "AndroidSwipeRefreshLayout" ? wrap : [...el.children].map((kid) => byNode.get(kid)).find((kid) => kid?.viewName === "PullToRefreshView")
			return control === undefined || !handles(control.handle, "refresh") ? undefined : { el, control }
		}
		return undefined
	}
	const pullTo = (p: NonNullable<typeof pull>) => {
		const node = p.control.node as HTMLElement
		if (p.control.viewName === "AndroidSwipeRefreshLayout") {
			setAttr(node, "data-pulling", p.by > 0 ? "" : undefined)
			node.style.setProperty("--pull", `${Math.min(p.by / 2, PULL + 16) - 48}px`)
			node.style.setProperty("--turn", `${p.by * 1.5}deg`)
		} else p.el.style.transform = p.by > 0 ? `translateY(${Math.min(p.by / 2, PULL)}px)` : ""
	}

	// ---- scroll edges: iOS bounces, Android stretches ---------------------------------------------

	const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches
	/** Draws the content `over` points past its edge: moved with resistance, or stretched from that edge. */
	const edge = (el: HTMLElement, across: boolean, over: number) => {
		const content = el.firstElementChild as HTMLElement | null
		if (content === null || still()) return
		content.style.transition = ""
		if (over === 0) {
			content.style.transform = ""
			return
		}
		const size = (across ? el.clientWidth : el.clientHeight) || 1
		if (os === "ios") {
			const by = Math.sign(over) * (1 - 1 / ((Math.abs(over) * 0.55) / size + 1)) * size
			content.style.transform = across ? `translateX(${by}px)` : `translateY(${by}px)`
		} else {
			const by = 1 + Math.min(Math.abs(over) / size, 1) * 0.15
			content.style.transformOrigin = across ? (over > 0 ? "0 50%" : "100% 50%") : over > 0 ? "50% 0" : "50% 100%"
			content.style.transform = across ? `scaleX(${by})` : `scaleY(${by})`
		}
	}
	/** Lets go of an edge: the content springs back. */
	const settle = (el: HTMLElement) => {
		const content = el.firstElementChild as HTMLElement | null
		if (content === null || content.style.transform === "") return
		content.style.transition = `transform ${os === "ios" ? ".5s cubic-bezier(.2,.9,.3,1)" : ".35s cubic-bezier(.2,0,0,1)"}`
		content.style.transform = ""
		content.addEventListener("transitionend", () => (content.style.transition = ""), { once: true })
	}
	// an iOS list bounces even when its rows fit, as `alwaysBounceVertical` does
	const scrolls = (el: HTMLElement, across: boolean) =>
		across ? el.scrollWidth > el.clientWidth : el.scrollHeight > el.clientHeight || os === "ios"

	const scrollerFor = (from: HTMLElement, dx: number, dy: number) => {
		const across = Math.abs(dx) > Math.abs(dy)
		if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return undefined
		for (let el: HTMLElement | null = from; el !== null && el !== root; el = el.parentElement) {
			if (!el.hasAttribute("data-scroll")) continue
			const sideways = el.style.overflowX === "auto"
			if (sideways === across && scrolls(el, across)) return { el, across }
		}
		return undefined
	}
	const touchOf = (event: PointerEvent) => {
		const { by, rect } = scale()
		return { pageX: (event.clientX - rect.left) / by, pageY: (event.clientY - rect.top) / by, locationX: 0, locationY: 0, identifier: 0, timestamp: event.timeStamp }
	}

	const onDown = (event: PointerEvent) => {
		if (!event.isPrimary || event.button > 0 || down !== undefined) return
		const e = entryAt(event.target)
		if (e === undefined) return
		down = { e, id: event.pointerId, x: event.clientX, y: event.clientY, mouse: event.pointerType !== "touch" }
		responder = false
		if (os === "android") ripple(e, event)
		// a press that drags off its view still ends here, as a finger lifted anywhere does
		if (event.pointerType !== "touch") root.setPointerCapture(event.pointerId)
		const touch = touchOf(event)
		emit(e, "topTouchStart", { touches: [touch], changedTouches: [touch] })
	}
	const onMove = (event: PointerEvent) => {
		if (down === undefined || event.pointerId !== down.id) return
		const touch = touchOf(event)
		emit(down.e, "topTouchMove", { touches: [touch], changedTouches: [touch] })
		if (!down.mouse) return
		if (pull === undefined && drag === undefined && !responder) {
			const found = pullFor(down.e.node as HTMLElement, event.clientX - down.x, event.clientY - down.y)
			if (found !== undefined) pull = { ...found, y: event.clientY, by: 0 }
		}
		if (pull !== undefined) {
			// at half the finger's speed, as a rubber band does
			pull.by = Math.max(0, (event.clientY - pull.y) / scale().by)
			pullTo(pull)
			return
		}
		if (drag === undefined && !responder) {
			const found = scrollerFor(down.e.node as HTMLElement, event.clientX - down.x, event.clientY - down.y)
			const e = found === undefined ? undefined : byNode.get(found.el)
			if (found === undefined || e === undefined) return
			drag = { e, el: found.el, across: found.across, x: event.clientX, y: event.clientY, t: event.timeStamp, v: 0, over: 0 }
			dragging.add(e)
			emit(e, "topScrollBeginDrag", scrollOf(found.el))
		}
		if (drag === undefined) return
		const { by } = scale()
		const moved = (drag.across ? event.clientX - drag.x : event.clientY - drag.y) / by
		const dt = Math.max(1, event.timeStamp - drag.t)
		drag.v = 0.8 * (moved / dt) + 0.2 * drag.v
		drag.x = event.clientX
		drag.y = event.clientY
		drag.t = event.timeStamp
		// past an edge the move goes to the edge first, then back to scrolling
		let rest = moved
		if (drag.over !== 0) {
			const next = drag.over + rest
			rest = Math.sign(next) === Math.sign(drag.over) ? 0 : next
			drag.over = rest === 0 ? next : 0
		}
		if (rest !== 0) {
			const el = drag.el
			const before = drag.across ? el.scrollLeft : el.scrollTop
			if (drag.across) el.scrollLeft -= rest
			else el.scrollTop -= rest
			drag.over += rest - (before - (drag.across ? el.scrollLeft : el.scrollTop))
		}
		edge(drag.el, drag.across, drag.over)
	}
	const onUp = (event: PointerEvent) => {
		if (down === undefined || event.pointerId !== down.id) return
		const { e } = down
		down = undefined
		const touch = touchOf(event)
		emit(e, event.type === "pointercancel" ? "topTouchCancel" : "topTouchEnd", { touches: [], changedTouches: [touch] })
		lift()
		if (pull !== undefined) {
			const { control, by } = pull
			pullTo({ ...pull, by: 0 })
			pull = undefined
			if (by / 2 >= PULL && event.type !== "pointercancel") {
				// as on a device, the control spins at once; the app's `refreshing: false` stops it
				if (control.viewName === "AndroidSwipeRefreshLayout") setAttr(control.node as HTMLElement, "data-refreshing", "")
				else refreshing(control.node as HTMLElement, true, undefined)
				emit(control, "topRefresh", {})
			}
			return
		}
		if (drag === undefined) return
		const { e: scroller, el, across, v, over } = drag
		drag = undefined
		emit(scroller, "topScrollEndDrag", scrollOf(el))
		if (over !== 0) {
			settle(el)
			dragging.delete(scroller)
			return
		}
		// a flick coasts on, as the platform's scroll views do
		const coast = -v * 220
		if (Math.abs(coast) > 4) el.scrollBy({ [across ? "left" : "top"]: coast, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
		else dragging.delete(scroller)
	}

	// Enter or Space activates the focused pressable, as a switch control or a keyboard does on a phone;
	// Escape asks the open modal to close, as Back does
	const onKey = (event: KeyboardEvent) => {
		const target = event.target as HTMLElement
		if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
			if (event.key !== "Escape") return
		}
		if ((event.key === "Enter" || event.key === " ") && !event.repeat) {
			const e = byNode.get(target)
			if (e === undefined || e.kind === "switch" || !handles(e.handle, "press", "pressIn", "click")) return
			event.preventDefault()
			emit(e, "topClick", {})
		} else if (event.key === "Escape") {
			const open = [...root.querySelectorAll<HTMLElement>("[data-modal]")].filter((el) => el.style.display !== "none").at(-1)
			const e = open === undefined ? undefined : byNode.get(open)
			// with no modal open, Android's Back goes to the app
			if (e === undefined && os !== "android") return
			event.preventDefault()
			event.stopPropagation()
			if (e === undefined) platform.back()
			else emit(e, "topRequestClose", {})
		}
	}

	// ---- Android's ripple, for a view that asks for one -------------------------------------------

	// over the surface, so the commits that redraw a pressed view leave it be
	const ripples = document.createElement("div")
	ripples.style.cssText = "position:absolute;inset:0;z-index:15;pointer-events:none"
	root.after(ripples)
	let pressed: HTMLElement | undefined
	const ripple = (from: Entry, event: PointerEvent) => {
		let e: Entry | undefined
		for (let n: Node | null = from.node; n !== null && n !== root; n = n.parentNode) {
			const found = byNode.get(n)
			if (found?.shadow?.props["nativeForegroundAndroid"] != null || found?.shadow?.props["nativeBackgroundAndroid"] != null) {
				e = found
				break
			}
		}
		if (e === undefined) return
		const p = e.shadow!.props
		const r = (p["nativeForegroundAndroid"] ?? p["nativeBackgroundAndroid"]) as { readonly color?: unknown; readonly borderless?: boolean; readonly rippleRadius?: number }
		const el = e.node as HTMLElement
		const { by, rect: at } = scale()
		const rect = el.getBoundingClientRect()
		const [w, h, x, y] = [rect.width / by, rect.height / by, (event.clientX - rect.left) / by, (event.clientY - rect.top) / by]
		const radius = r.rippleRadius ?? Math.hypot(Math.max(x, w - x), Math.max(y, h - y))
		const box = document.createElement("div")
		box.setAttribute("data-native-ripple", "")
		setAttr(box, "data-borderless", r.borderless === true ? "" : undefined)
		box.style.cssText = `left:${(rect.left - at.left) / by}px;top:${(rect.top - at.top) / by}px;width:${w}px;height:${h}px;border-radius:${getComputedStyle(el).borderRadius}`
		const dot = document.createElement("span")
		dot.style.cssText = `left:${x - radius}px;top:${y - radius}px;width:${radius * 2}px;height:${radius * 2}px;background:${r.color == null ? "rgba(127,127,127,.2)" : argb(r.color)}`
		box.append(dot)
		ripples.append(box)
		pressed = box
	}
	const lift = () => {
		const box = pressed
		pressed = undefined
		if (box === undefined) return
		box.setAttribute("data-up", "")
		setTimeout(() => box.remove(), 300)
	}

	// ---- a wheel or trackpad past a list's edge ----------------------------------------------------

	// A trackpad's flick ends in a tail of ever smaller wheel events, with nothing to tell them from
	// the finger's. Held out until the tail ended, the list sprang back once it looked still, under the
	// pointer about to press a row. So it springs back as the events start to shrink, as a flick into a
	// phone's edge does, and the rest of the tail leaves it be.
	let wheel: { readonly el: HTMLElement; readonly across: boolean; over: number; last: number; back: boolean; timer: ReturnType<typeof setTimeout> | undefined } | undefined
	const letGo = () => {
		if (wheel === undefined) return
		clearTimeout(wheel.timer)
		if (!wheel.back) settle(wheel.el)
		wheel = undefined
	}
	const onWheel = (event: WheelEvent) => {
		if (event.ctrlKey || drag !== undefined) return
		const across = Math.abs(event.deltaX) > Math.abs(event.deltaY)
		const delta = (across ? event.deltaX : event.deltaY) * (event.deltaMode === 1 ? 16 : 1)
		if (delta === 0) return
		let el: HTMLElement | undefined
		for (let n = event.target as HTMLElement | null; n !== null && n !== root; n = n.parentElement) {
			if (n.hasAttribute("data-scroll") && (n.style.overflowX === "auto") === across && scrolls(n, across)) {
				el = n
				break
			}
		}
		if (el === undefined) return
		const at = across ? Math.abs(el.scrollLeft) : el.scrollTop
		const end = across ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight
		const past = (delta < 0 && at <= 0) || (delta > 0 && at >= end - 1)
		if (wheel !== undefined && (wheel.el !== el || !past)) letGo()
		if (!past) return
		wheel ??= { el, across, over: 0, last: Infinity, back: false, timer: undefined }
		clearTimeout(wheel.timer)
		wheel.timer = setTimeout(letGo, 120)
		if (wheel.back) return
		if (Math.abs(delta) < wheel.last) {
			wheel.back = wheel.over !== 0
			if (wheel.back) return settle(el)
		}
		wheel.last = Math.abs(delta)
		const size = across ? el.clientWidth : el.clientHeight
		wheel.over = Math.max(-size, Math.min(size, wheel.over - delta / 2))
		edge(el, across, wheel.over)
	}

	// ---- animated styles ---------------------------------------------------------------------------

	// what the animation driver shows over a view's own styles, until it lets go
	const animated = new Map<number, Readonly<Record<string, string>>>()
	const overlay = (e: Entry) => {
		const css = animated.get(e.tag)
		if (css === undefined || e.kind === "raw") return
		for (const [key, value] of Object.entries(css)) (e.node as HTMLElement).style.setProperty(key, value)
	}
	const animate = (tag: number, css: Readonly<Record<string, string>> | undefined) => {
		const e = entries.get(tag)
		if (css === undefined) {
			if (!animated.delete(tag) || e?.shadow === undefined) return
			paint(e, e.shadow.props)
			return
		}
		animated.set(tag, css)
		if (e !== undefined) overlay(e)
	}
	let scrolled: (tag: number, payload: Readonly<Record<string, unknown>>) => void = () => {}

	// ---- scrolling ---------------------------------------------------------------------------------

	const dragging = new WeakSet<Entry>()
	const scrollOf = (el: HTMLElement) => ({
		contentOffset: { x: el.scrollLeft, y: el.scrollTop },
		contentSize: { width: el.scrollWidth, height: el.scrollHeight },
		layoutMeasurement: { width: el.clientWidth, height: el.clientHeight },
	})
	const onScroll = (event: Event) => {
		const e = byNode.get(event.target as Node)
		if (e === undefined || e.kind !== "scroll") return
		const el = e.node as HTMLElement
		if (!dragging.has(e)) {
			dragging.add(e)
			emit(e, "topScrollBeginDrag", scrollOf(el))
		}
		const payload = scrollOf(el)
		emit(e, "topScroll", payload)
		scrolled(e.tag, payload)
		remeasure()
	}
	const onScrollEnd = (event: Event) => {
		const e = byNode.get(event.target as Node)
		if (e === undefined || e.kind !== "scroll") return
		const el = e.node as HTMLElement
		dragging.delete(e)
		emit(e, "topScrollEndDrag", scrollOf(el))
		emit(e, "topMomentumScrollEnd", scrollOf(el))
	}

	root.addEventListener("pointerdown", onDown)
	// a phone's field keeps its focus when a button beside it is pressed: the touch layer blurs it
	// where native would, inside a scroll view, so the browser's own blur on mousedown is held back
	root.addEventListener("mousedown", (event) => {
		const field = document.activeElement
		const target = event.target as Element | null
		if (field === null || !root.contains(field) || !(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return
		if (target !== null && target.closest("input, textarea") === null) event.preventDefault()
	})
	root.addEventListener("pointermove", onMove)
	root.addEventListener("pointerup", onUp)
	root.addEventListener("pointercancel", onUp)
	root.addEventListener("keydown", onKey)
	root.addEventListener("wheel", onWheel, { passive: true })
	root.addEventListener("scroll", onScroll, true)
	root.addEventListener("scrollend", onScrollEnd, true)

	return {
		ui,
		animate,
		onScroll: (listener) => {
			scrolled = listener
		},
		dispose: () => {
			resized.disconnect()
			root.removeEventListener("pointerdown", onDown)
			root.removeEventListener("pointermove", onMove)
			root.removeEventListener("pointerup", onUp)
			root.removeEventListener("pointercancel", onUp)
			root.removeEventListener("keydown", onKey)
			root.removeEventListener("wheel", onWheel)
			root.removeEventListener("scroll", onScroll, true)
			letGo()
			ripples.remove()
			root.removeEventListener("scrollend", onScrollEnd, true)
			entries.clear()
		},
	}
}

// a clone's props: the old ones with the changes, `null` for one that's gone
const merge = (props: Props, changes: object): Props => {
	const out: Record<string, unknown> = { ...props }
	for (const [key, value] of Object.entries(changes)) {
		if (value === null) delete out[key]
		else out[key] = value
	}
	return out
}
