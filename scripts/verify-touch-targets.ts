// Loads every component page and the landing page's flagship templates as a phone (a coarse pointer,
// 390px wide) and fails on any visible button, link, field, tab, menu item, checkbox or switch whose
// hit area is under 44×44px. The hit area is the element's box, grown by an absolutely positioned
// ::before or ::after and by the label that wraps or names a field, then cut by any ancestor that
// clips. It also fails where a grown hit area takes the tap meant for a neighbour.
//
// It also fails when anything in an example runs past the example's edge at that width, with no box
// between them that clips or scrolls it: a long name or an unbroken email that pushes a row's numbers
// or its trailing button off the side.
//
// The issue tracker's preview is checked again in the states a person leaves it in, not only as it
// loads: with a row hovered, and with a row's menu open (a long press, then a press on a submenu's
// entry). Everything on screen counts in each, a menu's entries included. A state that can't be
// reached on the page fails it like a page that couldn't be loaded.
//
// A link inside running text is exempt. Anything else small on purpose carries
// `data-small-target="<why>"`; keep those rare.
//
//   bun scripts/verify-touch-targets.ts                 the built site in www/dist
//   TOUCH_URL=http://localhost:5173 bun scripts/verify-touch-targets.ts   a running server instead
//   bun scripts/verify-touch-targets.ts button chat     only the pages whose path contains one of these
import assert from "node:assert/strict"
import { chromium, type Locator, type Page } from "playwright"
import { flagshipSlugs } from "../www/src/landing/flagships.ts"
import { allPaths } from "../www/src/pages.ts"
import { distBuilt, distOrigin, serveDist } from "./check-pages.ts"

const minimum = 44
const filters = process.argv.slice(2)
// the landing page's flagships, from their plain list
const templates = flagshipSlugs.map((slug) => `/blocks/${slug}/preview`)
const paths = [...allPaths.filter((path) => /^\/docs\/components\/[^/]+$/u.test(path)), ...templates]
	.filter((path) => filters.length === 0 || filters.some((f) => path.includes(f)))
const lanes = Number(process.env["TOUCH_LANES"] ?? 4)

type Small = { readonly what: string; readonly size: string }

/** A state a page is checked in, besides as it loads: `reach` puts it there, or says why it can't be. */
type State = { readonly name: string; readonly reach: (page: Page) => Promise<string | undefined> }

const asLoaded: State = { name: "as it loads", reach: async () => undefined }

/** A finger held still on `target`: a long press, which opens what a long press opens there. */
const longPress = async (page: Page, target: Locator) => {
	const box = await target.boundingBox()
	if (box === null) throw new Error("Nothing to press on.")
	// past the row's own edge, where its cells and links start
	const point = { x: box.x + Math.min(120, box.width / 3), y: box.y + box.height / 2 }
	const session = await page.context().newCDPSession(page)
	try {
		await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] })
		await page.waitForTimeout(900)
		await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
		// the finger lifting is no press: the kit lets none through for half a second after a long press
		await page.waitForTimeout(600)
	} finally {
		await session.detach()
	}
}

/** The first row of the issue tracker's list, in its preview. */
const firstRow = (page: Page) => page.locator('[data-standalone] [role="row"][data-key^="r:"]').first()

/** Whether `locator` comes on screen within a few seconds. */
const arrives = (locator: Locator) => locator.first().waitFor({ state: "visible", timeout: 5000 }).then(() => true, () => false)

// The pointer over a row: a finger can't hover, but a tap leaves a row hovered until the next one, so
// what a hover reveals has to be a target on a phone too. The row's menu: a long press opens it, and a
// press on an entry with a submenu opens that. (The tracker turns selection off on a phone, so there
// is no selection state to check here.)
const trackerStates: ReadonlyArray<State> = [
	{
		name: "a row hovered",
		reach: async (page) => {
			const row = firstRow(page)
			if (await row.count() === 0) return "the list shows no row"
			await row.hover()
			return (await page.locator('[data-standalone] [role="row"]:hover').count()) === 0 ? "the pointer is over no row" : undefined
		},
	},
	{
		name: "a row's menu open",
		reach: async (page) => {
			const row = firstRow(page)
			if (await row.count() === 0) return "the list shows no row"
			// a page keeps its closed menus in the document: only what is on screen counts
			const menus = page.locator('[data-standalone] [role="menu"]:visible')
			await longPress(page, row)
			if (!(await arrives(menus))) return "a long press on a row opened no menu"
			// a press on an entry opens its submenu
			await page.locator('[data-standalone] [role="menuitem"][aria-haspopup="menu"]:visible').first().tap()
			return (await arrives(menus.nth(1))) ? undefined : "a press on the menu's entry with a submenu opened no submenu"
		},
	},
]

/** The states `path` is checked in: as it loads, and what its page lets a person leave open. */
const statesOf = (path: string): ReadonlyArray<State> => (path === "/blocks/issue-tracker/preview" ? [asLoaded, ...trackerStates] : [asLoaded])

const external = process.env["TOUCH_URL"]
const origin = external ?? distOrigin
assert(external !== undefined || distBuilt(), "Build the site first: bun run build.")

const settle = async (page: Page) => {
	await page.waitForFunction(() => document.querySelector("#preview[inert], [data-doc-example][inert], .starter-viewport[inert], .block-example[inert]") === null, null, { timeout: 30_000 })
	await page.waitForFunction(() => document.querySelector("[data-preview-wait]") === null, null, { timeout: 30_000 })
	await page.evaluate(() => document.fonts.ready.then(() => undefined))
	await page.waitForTimeout(300)
}

/** Runs in the page: every target under the minimum in the given roots. */
const measure = (args: { readonly roots: ReadonlyArray<string>; readonly minimum: number }): Array<Small> => {
	const { minimum } = args
	type Box = { left: number; top: number; right: number; bottom: number }
	const selector = [
		"button", "a[href]", "input:not([type=hidden])", "select", "textarea", "summary", "[role=button]", "[role=link]", "[role=tab]",
		"[role=menuitem]", "[role=menuitemcheckbox]", "[role=menuitemradio]", "[role=checkbox]", "[role=switch]", "[role=radio]", "[role=option]",
	].join(",")
	const roots = args.roots.flatMap((s) => [...document.querySelectorAll(s)])
	const targets = [...new Set(roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>(selector)]))]
	const px = (v: string) => (v.endsWith("px") ? Number.parseFloat(v) : Number.NaN)
	const union = (a: Box, b: Box): Box => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) })
	const intersect = (a: Box, b: Box): Box => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) })
	const width = (b: Box) => Math.max(0, b.right - b.left)
	const height = (b: Box) => Math.max(0, b.bottom - b.top)
	const boxOf = (el: Element): Box => {
		const r = el.getBoundingClientRect()
		return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
	}
	/** an absolutely positioned pseudo-element's box, against its containing block's padding box: the
	 * element's own, or the nearest positioned ancestor's for a link stretched over its card */
	const pseudo = (el: Element, which: "::before" | "::after"): { box: Box; block: Element } | undefined => {
		const s = getComputedStyle(el, which)
		if (s.content === "none" || s.content === "normal" || s.display === "none" || s.pointerEvents === "none") return undefined
		if (s.position !== "absolute") return undefined
		let block: Element | null = el
		while (block !== null && getComputedStyle(block).position === "static") block = block.parentElement
		if (block === null) return undefined
		const own = getComputedStyle(block)
		const r = block.getBoundingClientRect()
		const pad = { left: r.left + px(own.borderLeftWidth), top: r.top + px(own.borderTopWidth), right: r.right - px(own.borderRightWidth), bottom: r.bottom - px(own.borderBottomWidth) }
		const [l, t, ri, b, w, h] = [px(s.left), px(s.top), px(s.right), px(s.bottom), px(s.width), px(s.height)]
		const left = !Number.isNaN(l) ? pad.left + l : !Number.isNaN(ri) && !Number.isNaN(w) ? pad.right - ri - w : Number.NaN
		const right = !Number.isNaN(ri) ? pad.right - ri : !Number.isNaN(w) ? left + w : Number.NaN
		const top = !Number.isNaN(t) ? pad.top + t : !Number.isNaN(b) && !Number.isNaN(h) ? pad.bottom - b - h : Number.NaN
		const bottom = !Number.isNaN(b) ? pad.bottom - b : !Number.isNaN(h) ? top + h : Number.NaN
		return [left, right, top, bottom].some(Number.isNaN) ? undefined : { box: { left, top, right, bottom }, block }
	}
	/** the label a tap on also reaches the control: one that wraps it or names it with `for` */
	const labelOf = (el: HTMLElement): HTMLElement | undefined => {
		const labels = "labels" in el ? (el.labels as NodeListOf<HTMLLabelElement> | null) : null
		return labels?.[0] ?? undefined
	}
	/** a link that sits in a line of text */
	/** a link in running text: it flows inline among words of its own block, not as an item in a row */
	const inProse = (el: HTMLElement) => {
		if (el.tagName !== "A" || !getComputedStyle(el).display.startsWith("inline")) return false
		// the line it sits in, past any inline wrappers (a <strong>, a <span>)
		let block = el.parentElement
		while (block !== null && getComputedStyle(block).display === "inline") block = block.parentElement
		if (block === null || !/^(block|list-item|inline-block|table-cell)$/u.test(getComputedStyle(block).display)) return false
		const words = [...block.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && /\p{L}{2}/u.test(n.textContent ?? ""))
		return words.length > 0 || [...block.querySelectorAll(":scope > :not(a)")].some((n) => getComputedStyle(n).display === "inline" && /\p{L}{2}/u.test(n.textContent ?? ""))
	}
	/** what the ancestors that clip leave of a box: from the parent, or from the element itself */
	// A hit area may run past the edge of a canvas (`data-canvas`) and the frame that rounds it: the
	// reader pans to bring a pin at the edge into reach, so only what's drawn there has to show.
	// `scrollers` counts a box that scrolls (overflow auto or scroll) as clipping too, as it does on screen
	const clipOf = (el: Element, self = false, hit = false, scrollers = false): Box => {
		let clip: Box = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity }
		let canvas: Box | undefined
		const same = (x: Box, y: Box) => Math.abs(x.left - y.left) < 1 && Math.abs(x.right - y.right) < 1 && Math.abs(x.top - y.top) < 1 && Math.abs(x.bottom - y.bottom) < 1
		for (let a = self ? el : el.parentElement; a !== null; a = a.parentElement) {
			const s = getComputedStyle(a)
			if (hit && a.hasAttribute("data-canvas")) canvas = boxOf(a)
			if (canvas !== undefined && same(canvas, boxOf(a))) continue
			const clips = scrollers ? /hidden|clip|auto|scroll/u : /hidden|clip/u
			if (clips.test(s.overflowX) || clips.test(s.overflowY)) {
				const r = boxOf(a)
				clip = intersect(clip, {
					left: clips.test(s.overflowX) ? r.left : -Infinity, right: clips.test(s.overflowX) ? r.right : Infinity,
					top: clips.test(s.overflowY) ? r.top : -Infinity, bottom: clips.test(s.overflowY) ? r.bottom : Infinity,
				})
			}
		}
		return clip
	}
	const describe = (el: HTMLElement) => {
		const role = el.getAttribute("role")
		const name = (el.getAttribute("aria-label") ?? el.getAttribute("title") ?? (el instanceof HTMLInputElement ? el.placeholder || el.type : "") ?? "").trim()
			|| (el.textContent ?? "").replace(/\s+/gu, " ").trim()
		return `${el.tagName.toLowerCase()}${role ? `[role=${role}]` : ""} "${name.slice(0, 40)}"`
	}

	const measured: Array<{ el: HTMLElement; drawn: Box; hit: Box }> = []
	const small: Array<Small> = []
	for (const el of targets) {
		if (el.closest("[data-small-target], [aria-hidden=true], [inert], [hidden]") !== null) continue
		if (!el.checkVisibility({ opacityProperty: false, visibilityProperty: true })) continue
		// a press passes through it: not a target here
		if (getComputedStyle(el).pointerEvents === "none") continue
		const drawn = boxOf(el)
		const label = labelOf(el)
		// a visually hidden field is drawn by its label
		if ((width(drawn) <= 2 || height(drawn) <= 2) && label === undefined) continue
		if (inProse(el)) continue
		/** a box grown by its absolutely positioned pseudo-elements */
		// an absolutely positioned pseudo-element is clipped from its containing block outward, not by
		// a clipping box between (a line-clamped label doesn't cut a card-wide link)
		const grown = (part: HTMLElement) => {
			let box = intersect(boxOf(part), clipOf(part, false, true))
			for (const which of ["::before", "::after"] as const) {
				const extra = pseudo(part, which)
				if (extra !== undefined) box = union(box, intersect(extra.box, clipOf(extra.block, true, true)))
			}
			return box
		}
		// cut off by a clipping ancestor: scrolled away (part way out of a scroller, such as the last
		// column of a wide table on a phone), or a slide not showing
		const seen = intersect(drawn, clipOf(el, false, false, true))
		if (width(seen) < width(drawn) - 1 || height(seen) < height(drawn) - 1) continue
		// a visually hidden control (a slider's range input) takes presses on what draws it: its parent
		const s = getComputedStyle(el)
		const hidden = /rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/u.test(s.clip) || /inset\(50%\)/u.test(s.clipPath)
		const hit = hidden && el.parentElement !== null ? grown(el.parentElement) : grown(el)
		// a tap on the control or on its label: either can be the big one
		const area = label === undefined ? hit : [hit, grown(label)].sort((x, y) => Math.min(width(y), height(y)) - Math.min(width(x), height(x)))[0]!
		measured.push({ el, drawn, hit })
		if (width(area) < minimum - 0.5 || height(area) < minimum - 0.5) {
			small.push({ what: describe(el), size: `${Math.round(width(area))}×${Math.round(height(area))}` })
		}
	}
	// a hit area grown past the drawing must not take a tap meant for a neighbour: at the middle of
	// each neighbour it reaches into, the neighbour has to be what a tap lands on
	for (const a of measured) {
		for (const b of measured) {
			if (a === b || a.el.contains(b.el) || b.el.contains(a.el) || labelOf(a.el)?.contains(b.el) === true) continue
			// a menu lies over what is outside it, the menu it opened from included: its entries are what a
			// tap lands on there
			const menu = a.el.closest("[data-menu-popup]")
			if (menu !== null && !menu.contains(b.el)) continue
			const o = intersect(a.hit, b.drawn)
			if (width(o) < 1 || height(o) < 1) continue
			b.el.scrollIntoView({ block: "center", inline: "center" })
			const r = b.el.getBoundingClientRect()
			const landed = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
			if (landed !== null && a.el.contains(landed) && !b.el.contains(landed)) {
				small.push({ what: `${describe(a.el)} takes taps meant for ${describe(b.el)}`, size: `${Math.round(width(o))}×${Math.round(height(o))}` })
			}
		}
	}
	return small
}

/** Runs in the page: what runs past the edge of each root by more than a few pixels, unclipped. */
const spills = (roots: ReadonlyArray<string>): Array<Small> => {
	const found: Array<Small> = []
	// a hover fill may bleed a few pixels past the text it lines up with
	const slack = 8
	for (const root of roots.flatMap((s) => [...document.querySelectorAll<HTMLElement>(s)])) {
		const edge = root.getBoundingClientRect()
		const over = (el: Element) => {
			const r = el.getBoundingClientRect()
			return r.width > 0 && r.height > 0 && (r.right > edge.right + slack || r.left < edge.left - slack)
		}
		const clipped = (el: Element) => {
			for (let a = el.parentElement; a !== null && a !== root; a = a.parentElement) {
				const s = getComputedStyle(a)
				if (s.overflowX !== "visible" || s.position === "fixed" || a.hasAttribute("data-canvas")) return true
			}
			return false
		}
		for (const el of root.querySelectorAll("*")) {
			// popups sit in the top layer, over the page; drawings report their own parts
			if (el.closest("[popover], dialog, svg > *") !== null || getComputedStyle(el).position === "fixed") continue
			// only the outermost box that runs over: the rows inside it run over with it
			if (!over(el) || (el.parentElement !== null && el.parentElement !== root && over(el.parentElement))) continue
			if (clipped(el)) continue
			const r = el.getBoundingClientRect()
			const text = (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/gu, " ").trim().slice(0, 40)
			found.push({ what: `${el.tagName.toLowerCase()} "${text}" runs past its example`, size: `${Math.round(r.left - edge.left)}..${Math.round(r.right - edge.left)} of ${Math.round(edge.width)}px` })
		}
	}
	return found
}

/** Every check to make: each page as it loads, then again in each state a person can leave it in. */
const checks = paths.flatMap((path) => statesOf(path).map((state) => ({ path, state })))

const started = performance.now()
const browser = await chromium.launch(process.env["CHROME_PATH"] ? { executablePath: process.env["CHROME_PATH"] } : {})
const found = new Map<string, Array<Small>>()
const failures: Array<string> = []
try {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" })
	if (external === undefined) await serveDist(context)
	const queue = [...checks]
	await Promise.all(Array.from({ length: lanes }, async () => {
		const page = await context.newPage()
		for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
			const { path, state } = next
			const label = state === asLoaded ? path : `${path} with ${state.name}`
			try {
				await page.goto(`${origin}${path}`, { waitUntil: "load", timeout: 60_000 })
				await settle(page)
				assert(await page.evaluate(() => matchMedia("(pointer: coarse)").matches), "the page doesn't see a coarse pointer")
				const why = await state.reach(page)
				if (why !== undefined) {
					failures.push(`${label}: ${why}`)
					continue
				}
				// what a state opened takes a moment to take presses, and counts as a target only then
				await page.waitForTimeout(400)
				const roots = path.startsWith("/docs/") ? ["#preview [data-example-panel]:not([hidden])", "[data-doc-example] [data-example-panel]:not([hidden])"] : ["[data-standalone]"]
				// what runs over first: checking a tap's neighbours scrolls them into view, which moves the page
				const spilled = await page.evaluate(spills, roots)
				const small = [...await page.evaluate(measure, { roots, minimum }), ...spilled]
				if (small.length > 0) found.set(label, small)
			} catch (error) {
				failures.push(`${label}: ${String(error).split("\n")[0]}`)
			}
		}
		await page.close()
	}))
} finally {
	await browser.close()
}

const seconds = ((performance.now() - started) / 1000).toFixed(0)
const count = [...found.values()].reduce((n, list) => n + list.length, 0)
for (const [page, list] of found) {
	console.error(`\n${page}`)
	const counted = Map.groupBy(list, (s) => `${s.what} ${s.size}`)
	for (const [line, same] of counted) console.error(`  ${line}${same.length > 1 ? ` (×${same.length})` : ""}`)
}
for (const failure of failures) console.error(`Couldn't check ${failure}`)
const further = checks.length - paths.length
const scope = `${paths.length} pages${further === 0 ? "" : `, as each loads and in ${further} more states`}`
assert.equal(count + failures.length, 0, `${count} touch targets under ${minimum}×${minimum}px, taking taps from a neighbour, or running off their example, on ${found.size} of ${checks.length} pages and states, ${failures.length} unchecked (${seconds}s).`)
console.log(`Every touch target on ${scope} is at least ${minimum}×${minimum}px at 390px with a coarse pointer (${seconds}s).`)
