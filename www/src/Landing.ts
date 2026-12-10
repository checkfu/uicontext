import { Command, Component, Mount, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Queue, Schema, Stream } from "effect"
import { Popover, PopoverTrigger } from "../../src/Popover.ts"
import { blockHref } from "./BlockCatalog.ts"
import { CodeLines } from "./Code.ts"
import { CopyIcon } from "./Copy.ts"
import { highlight } from "./Highlight.ts"
import { Icon } from "./icons.ts"
import { installCommandFor } from "./Install.ts"
import { hasTemplatePhone, NativeMark, SmallPhone } from "./Phone.ts"
import { deferredStill, flagships, type LandingApp, moreApps, piecesOf, previewHref, stillHref } from "./landing/apps.ts"
import { AppIsland, preloadWhenIdle, type Wake } from "./landing/AppIsland.ts"
import { nestAppHeadings } from "./landing/headings.ts"
import { AppIcon } from "./landing/icons.ts"
import { templateRoot } from "./templateRoots.ts"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../src/Sx.ts"
import { color, elevation, family, leading, motion, tracking, weight } from "../../src/tokens.stylex.ts"
import { pill } from "./controls.ts"
import { tone } from "./site.stylex.ts"

// The home page is the apps. A short hero, then one app live in a window with a tab per flagship,
// then every app as a live card. The server renders all of them, so the page reads complete at first
// paint; the hero's app hydrates at once and each card when it nears the viewport.

const first = flagships[0]!
const heroId = (slug: string) => `hero:${slug}`
const tabId = (slug: string) => `app-tab-${slug}`

// The first app's code starts loading with this module, so the hero hydrates as soon as it can.
if (typeof document !== "undefined") void templateRoot(first.slug).preload().catch(() => undefined)

const Message = UiSchema.TaggedEnum({
	ClickedTab: { slug: Schema.String },
	PressedTabKey: { key: Schema.String },
	PointedAtTab: { slug: Schema.String },
	ToggledPieces: { open: Schema.Boolean },
	PickedNative: { native: Schema.Boolean },
	PressedEscapeInApp: {},
})
type Message = typeof Message.Type

const FocusElement = Command.make("Landing.FocusElement", { args: { selector: Schema.String } }, ({ selector }) =>
	Effect.sync(() => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })))

/**
 * Scrolls the tab row, and only it, so the active tab is in full view: a row too wide for the screen
 * keeps the selection visible as arrows or clicks move it. No smooth scroll; the keys repeat.
 */
const RevealTab = Command.make("Landing.RevealTab", { args: { id: Schema.String } }, ({ id }) =>
	Effect.sync(() => {
		const tab = document.getElementById(id)
		const row = tab?.parentElement
		if (tab === null || row === null || row === undefined) return
		const pad = parseFloat(getComputedStyle(row).scrollPaddingInlineStart) || 0
		const box = row.getBoundingClientRect()
		const at = tab.getBoundingClientRect()
		if (at.left < box.left + pad) row.scrollLeft -= box.left + pad - at.left
		else if (at.right > box.right - pad) row.scrollLeft += at.right - (box.right - pad)
	}))

const PreloadApp = Command.make("Landing.PreloadApp", { args: { slug: Schema.String } }, ({ slug }) =>
	Effect.promise(() => templateRoot(slug).preload().catch(() => undefined)))

/** Loads every flagship's code once the browser is idle, so switching tabs never waits. */
const PreloadFlagships = Mount.make("Landing.PreloadFlagships", {}, () =>
	Effect.sync(() => preloadWhenIdle(flagships.map(({ slug }) => slug))).pipe(Effect.as(Component.noop)))

/** The apps' h1s read as level 2, under the page's title. */
const NestHeadings = Mount.makeStream("Landing.NestHeadings", {}, (node: HTMLElement) =>
	Stream.callback<Message>(() => Effect.acquireRelease(Effect.sync(() => nestAppHeadings(node)), (stop) => Effect.sync(stop))),
)

/**
 * Escape that the app didn't use (no popup or dialog open in it) hands focus back to the tabs, so a
 * keyboard can always leave the app it entered.
 */
const LeaveOnEscape = Mount.makeStream("Landing.LeaveOnEscape", {}, (node: HTMLElement) =>
	Stream.callback<Message>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const keydown = (event: KeyboardEvent) => {
					if (event.key !== "Escape" || event.defaultPrevented) return
					if (node.querySelector(":popover-open, dialog[open], [aria-modal=true]:not([inert])") !== null) return
					Queue.offerUnsafe(queue, Message.PressedEscapeInApp())
				}
				node.addEventListener("keydown", keydown)
				return () => node.removeEventListener("keydown", keydown)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

/**
 * Once the page has loaded and the browser is idle, the "More templates" cards get their stills, one
 * after another. A card that already went live has no still to fill.
 */
const LoadStills = Mount.make("Landing.LoadStills", {}, (node: HTMLElement) =>
	Effect.sync(() => {
		const sheets = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'), (link) => link.outerHTML).join("")
		const fill = async () => {
			for (const host of Array.from(node.querySelectorAll<HTMLElement>("[data-app-still]"))) {
				const slug = host.dataset.appStill
				if (slug === undefined || host.shadowRoot !== null || !deferredStill(slug)) continue
				const html = await fetch(stillHref(slug)).then((response) => (response.ok ? response.text() : "")).catch(() => "")
				if (html === "" || !host.isConnected || host.shadowRoot !== null) continue
				host.attachShadow({ mode: "open" }).innerHTML = sheets + html
			}
		}
		const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(() => void fill(), { timeout: 3000 }) : setTimeout(fill, 500))
		if (document.readyState === "complete") idle()
		else addEventListener("load", idle, { once: true })
	}).pipe(Effect.as(Component.noop)))

const MEDIUM = "@media (max-width: 70rem)"
// the stage is wide enough for the web app and the phone side by side
const WIDE = "@container (min-width: 60rem)"
const PHONE = "@media (max-width: 639px)"
const HOVER = "@media (hover: hover) and (pointer: fine)"
const COARSE = "@media (pointer: coarse)"
// tabs that don't fit scroll sideways, fading at each edge that has more, where the browser can tie
// the fades to the scroll (stage-tabs-fade in base.css); elsewhere a thin scrollbar says there is more
const SCROLL_LINKED = "@supports (animation-timeline: scroll())"
const NOT_SCROLL_LINKED = "@supports not (animation-timeline: scroll())"
const fade = (side: string) =>
	`linear-gradient(to ${side}, transparent, #000 var(--tabs-fade-start), #000 calc(100% - var(--tabs-fade-end)), transparent)`

const hero = stylex.create({
	// one column for the whole page, the header's: every block below starts and ends on its edges
	page: { width: "min(100% - 2 * var(--gutter), var(--shell))", marginInline: "auto", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", paddingBottom: "2rem" },
	root: { display: "grid", justifyItems: "start", minWidth: 0, paddingTop: "clamp(3rem, 7vw, 5rem)" },
	title: { maxWidth: "52rem", fontSize: "clamp(2rem, 4.2vw, 2.875rem)", lineHeight: leading.title, letterSpacing: tracking.display, fontWeight: weight.semibold, textWrap: "balance" },
	sub: { maxWidth: "44rem", marginTop: "1rem", color: color.muted, fontSize: "clamp(1rem, 1.6vw, 1.0625rem)", lineHeight: leading.prose, textWrap: "pretty" },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem", minWidth: 0, maxWidth: "100%", marginTop: "2rem" },
	install: {
		display: "flex",
		alignItems: "center",
		gap: "0.25rem",
		minWidth: 0,
		maxWidth: "100%",
		paddingTop: "0.1875rem",
		paddingRight: "0.1875rem",
		paddingBottom: "0.1875rem",
		paddingLeft: { default: "0.875rem", ":has(> [role=group])": "0.1875rem" },
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "999px",
		backgroundColor: color.raised,
	},
	// both commands share one cell, so the pill keeps the longer one's width as the switch swaps them
	commands: { display: "grid", minWidth: 0, marginInlineStart: { default: null, ":not(:first-child)": "0.5rem" } },
	command: { gridRow: "1", gridColumn: "1", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: tone.text, fontSize: "0.8125rem" },
	away: { visibility: "hidden" },
	hosts: { display: "inline-flex", flexShrink: 0, gap: "0.125rem", padding: "0.125rem", borderRadius: "999px", backgroundColor: color.selected },
	host: {
		height: { default: "1.75rem", [COARSE]: "2.25rem" },
		paddingInline: "0.625rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: "999px",
		backgroundColor: "transparent",
		color: { default: color.muted, [HOVER]: { default: color.muted, ":hover": color.fg } },
		fontFamily: family.sans,
		fontSize: "0.75rem",
		fontWeight: weight.medium,
		cursor: "pointer",
		touchAction: "manipulation",
		scale: { default: null, ":active": motion.press },
		transitionProperty: "background-color, color, scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: `${motion.ease}, ${motion.ease}, ${motion.easeOut}`,
	},
	hostOn: { borderColor: color.line, backgroundColor: color.panel, color: color.fg },
	prompt: { marginInlineEnd: "0.5rem", color: color.faint, userSelect: "none" },
	// a fingertip gets a 44px target
	start: { minHeight: { default: "2.25rem", [COARSE]: "2.75rem" } },
})

// The stage: a tab per flagship over one app in a window. The app lays out at the window's width, at
// least 1200px, and 720px tall; a narrower window scales it down. On a phone it fills the width and
// shows its phone layout.
const stage = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "0.75rem", minWidth: 0, marginTop: "clamp(2.5rem, 5vw, 3.5rem)" },
	tabs: {
		display: "flex",
		gap: "0.25rem",
		overflowX: "auto",
		overscrollBehaviorX: "contain",
		scrollbarWidth: { default: "none", [NOT_SCROLL_LINKED]: "thin" },
		scrollPaddingInline: "3rem",
		paddingBottom: { default: null, [NOT_SCROLL_LINKED]: "0.25rem" },
		WebkitMaskImage: { default: fade("right"), ":dir(rtl)": fade("left") },
		maskImage: { default: fade("right"), ":dir(rtl)": fade("left") },
		animationName: { default: null, [SCROLL_LINKED]: "stage-tabs-fade" },
		animationTimingFunction: "linear",
		animationFillMode: "both",
		animationTimeline: { default: null, [SCROLL_LINKED]: "scroll(self inline)" },
		// arrow keys move the selection at once
		"--tab-motion": { default: motion.fast, ":has(:focus-visible)": "0s" },
		"::-webkit-scrollbar": { display: "none" },
	},
	tab: {
		display: "inline-flex",
		flexShrink: 0,
		alignItems: "center",
		gap: "0.4375rem",
		height: { default: "2.25rem", [COARSE]: "2.75rem" },
		paddingInline: "0.8125rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: "999px",
		backgroundColor: "transparent",
		color: { default: color.muted, [HOVER]: { default: color.muted, ":hover": color.fg } },
		fontFamily: family.sans,
		fontSize: "0.8125rem",
		fontWeight: weight.medium,
		lineHeight: leading.solid,
		whiteSpace: "nowrap",
		cursor: "pointer",
		userSelect: "none",
		WebkitUserSelect: "none",
		touchAction: "manipulation",
		scale: { default: null, ":active": motion.press },
		// inset, so the scrolling row never clips it
		outlineOffset: { default: null, ":focus-visible": "-2px" },
		transitionProperty: "background-color, color, border-color, scale",
		transitionDuration: "var(--tab-motion)",
		transitionTimingFunction: `${motion.ease}, ${motion.ease}, ${motion.ease}, ${motion.easeOut}`,
	},
	selected: { borderColor: color.line, backgroundColor: color.selected, color: color.fg },
	frame: {
		containerType: "inline-size",
		minWidth: 0,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.875rem",
		backgroundColor: color.panel,
		boxShadow: elevation.raised,
		overflow: "clip",
	},
	bar: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: "1rem",
		minHeight: "3rem",
		paddingBlock: "0.5rem",
		paddingInlineStart: "1rem",
		paddingInlineEnd: "0.5rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.raised,
	},
	// on a phone the tab above names the app, and the bar keeps its room for the actions
	title: { display: { default: "flex", [PHONE]: "none" }, alignItems: "baseline", gap: "0.625rem", minWidth: 0, fontSize: "0.8125rem" },
	name: { flexShrink: 0, color: color.fg, fontWeight: weight.semibold },
	// the line about the app gives way on a narrow window
	tagline: {
		display: { default: null, "@container (max-width: 44rem)": "none" },
		minWidth: 0,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		color: color.muted,
	},
	actions: { display: "flex", flexShrink: 0, alignItems: "center", gap: "0.25rem" },
	action: {
		display: "inline-flex",
		alignItems: "center",
		gap: "0.375rem",
		height: { default: "2rem", [COARSE]: "2.75rem" },
		paddingInline: "0.625rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: "0.5rem",
		backgroundColor: { default: "transparent", [HOVER]: { default: "transparent", ":hover": color.hover } },
		color: { default: tone.text, [HOVER]: { default: tone.text, ":hover": color.fg } },
		fontFamily: family.sans,
		fontSize: "0.8125rem",
		fontWeight: weight.medium,
		lineHeight: leading.solid,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		userSelect: "none",
		WebkitUserSelect: "none",
		touchAction: "manipulation",
		scale: { default: null, ":active": motion.press },
		transitionProperty: "background-color, color, scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: `${motion.ease}, ${motion.ease}, ${motion.easeOut}`,
	},
	// on a phone the app already fills the screen's width
	primary: {
		display: { default: "inline-flex", [PHONE]: "none" },
		borderColor: color.line,
		backgroundColor: { default: color.panel, [HOVER]: { default: color.panel, ":hover": color.hover } },
		color: color.fg,
	},
	count: {
		minWidth: "1.25rem",
		paddingBlock: "0.125rem",
		paddingInline: "0.3125rem",
		borderRadius: "999px",
		backgroundColor: color.selected,
		color: color.muted,
		fontSize: "0.6875rem",
		fontVariantNumeric: "tabular-nums",
		textAlign: "center",
	},
	pieces: { width: "min(92vw, 26rem)", maxWidth: "min(92vw, 26rem)" },
	piecesHead: { paddingTop: "0.5rem", paddingInline: "0.625rem", paddingBottom: "0.375rem", color: color.muted, fontSize: "0.75rem" },
	piecesList: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "0.125rem", margin: 0, paddingTop: 0, paddingInline: "0.125rem", paddingBottom: "0.25rem", listStyle: "none" },
	piece: {
		display: "block",
		paddingBlock: "0.375rem",
		paddingInline: "0.5rem",
		borderRadius: "0.375rem",
		backgroundColor: { default: null, ":focus-visible": color.hover, [HOVER]: { default: null, ":focus-visible": color.hover, ":hover": color.hover } },
		color: { default: tone.text, ":focus-visible": color.fg, [HOVER]: { default: tone.text, ":focus-visible": color.fg, ":hover": color.fg } },
		fontSize: "0.8125rem",
		textDecoration: "none",
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	// the window: 720px tall once it is 1200px wide, the app's proportions below that; on a phone,
	// the app's own phone layout at the screen's width
	window: {
		containerType: "inline-size",
		contain: "strict",
		position: "relative",
		height: { default: "min(720px, 60cqi)", [PHONE]: "min(42rem, 100svh - 9rem)" },
		overflow: "hidden",
		backgroundColor: color.panel,
	},
	// --fit is the window's width over the app's, set by fitStages in entry.ts. CSS can't divide two
	// lengths in every engine: the tangent-of-atan2 trick gives Safari 26 a negative scale.
	scale: {
		width: { default: "max(1200px, 100cqi)", [PHONE]: "100%" },
		height: { default: "720px", [PHONE]: "100%" },
		transformOrigin: { default: "0 0", ":dir(rtl)": "100% 0" },
		transform: { default: "scale(min(1, var(--fit, 1)))", [PHONE]: "none" },
		marginInlineStart: { default: null, ":dir(rtl)": "auto" },
	},
	// both hosts side by side once the stage is wide; one at a time, picked in the bar, below that
	hosts: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", [WIDE]: "minmax(0, 1fr) 20rem" },
	},
	// at two hosts the window is as tall as the phone beside it, and the app lays out to fill it
	paired: { height: { default: "min(720px, 60cqi)", [PHONE]: "min(42rem, 100svh - 9rem)", [WIDE]: "max(35rem, 0.6 * (100cqi - 20rem))" } },
	// the window's height at the app's scale; on a phone the app fills the window as it is
	pairedScale: { height: { default: "calc(100% / min(1, var(--fit, 1)))", [PHONE]: "100%" } },
	away: { display: { default: "none", [WIDE]: null } },
	native: {
		display: { default: "grid", [WIDE]: "grid" },
		alignContent: "center",
		justifyItems: "center",
		gap: "0.875rem",
		paddingBlock: { default: "2rem", [WIDE]: "1rem" },
		borderInlineStartWidth: { default: 0, [WIDE]: 1 },
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		backgroundColor: color.raised,
	},
	nativeAway: { display: { default: "none", [WIDE]: "grid" } },
	caption: { color: color.muted, fontSize: "0.75rem", textAlign: "center" },
	platform: { display: { default: "inline-flex", [WIDE]: "none" }, gap: "0.125rem", padding: "0.125rem", marginInlineEnd: "0.25rem", borderRadius: "0.5rem", backgroundColor: color.selected },
	platformOption: {
		height: { default: "1.75rem", [COARSE]: "2.5rem" },
		paddingInline: "0.625rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: "0.375rem",
		backgroundColor: "transparent",
		color: { default: tone.text, [HOVER]: { default: tone.text, ":hover": color.fg } },
		fontFamily: family.sans,
		fontSize: "0.8125rem",
		fontWeight: weight.medium,
		cursor: "pointer",
		touchAction: "manipulation",
		scale: { default: null, ":active": motion.press },
		transitionProperty: "background-color, color, scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: `${motion.ease}, ${motion.ease}, ${motion.easeOut}`,
	},
	platformOn: { borderColor: color.line, backgroundColor: color.panel, color: color.fg },
	hint: { display: { default: null, [PHONE]: "none" }, color: color.faint, fontSize: "0.75rem" },
	key: {
		paddingBlock: "0.0625rem",
		paddingInline: "0.3125rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.25rem",
		backgroundColor: color.raised,
		color: color.muted,
		fontFamily: family.sans,
		fontSize: "0.6875rem",
		fontWeight: weight.medium,
		lineHeight: leading.title,
	},
})

// One core, two hosts: the sentence beside the code that shows it.
const core = stylex.create({
	root: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 20rem) minmax(0, 1fr)", [MEDIUM]: "minmax(0, 1fr)" },
		alignItems: "start",
		gap: "clamp(1.25rem, 4vw, 3rem)",
		minWidth: 0,
		marginTop: "clamp(4rem, 8vw, 6rem)",
	},
	text: { display: "grid", gap: "0.75rem" },
	code: { minWidth: 0, borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: "0.875rem", overflow: "hidden" },
})

const coreSample = `// Counter.core.ts: the model and update, shared
export const CounterLogic = Component.define({
  name: "Counter",
  model: Schema.Struct({ count: Schema.Number }),
  message: CounterMessage,
}).logic({
  init: () => ({ count: 0 }),
  update: { ClickedAdd: ($) => $.evolve({ count: $.model.count + 1 }) },
})

// Counter.ts: the web view, in the DOM
export const Counter = Html.component(CounterLogic).make({
  view: (h, { count }) =>
    h.button.on("click", CounterMessage.ClickedAdd()).children(\`Added \${count}\`),
})

// native/Counter.ts: the native view, through Fabric
export const Counter = Native.component(CounterLogic).make({
  view: (h, { count }) =>
    Button(h, { label: \`Added \${count}\`, onPress: CounterMessage.ClickedAdd() }),
})`
const coreLines = highlight(coreSample)

// Every other app: a live card each, the app laid out at 1200×750 and scaled to the card.
const cards = stylex.create({
	root: { display: "grid", gap: "1.5rem", minWidth: 0, marginTop: "clamp(4rem, 8vw, 6rem)" },
	head: { display: "flex", alignItems: "end", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem" },
	headText: { display: "grid", gap: "0.5rem" },
	title: { fontSize: "clamp(1.5rem, 3vw, 2rem)", fontWeight: weight.semibold, letterSpacing: tracking.display, lineHeight: leading.title },
	sub: { maxWidth: "36rem", color: color.muted, fontSize: "1rem", lineHeight: leading.prose },
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [MEDIUM]: "repeat(2, minmax(0, 1fr))", [PHONE]: "minmax(0, 1fr)" },
		gap: "1rem",
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	card: {
		display: "grid",
		gridTemplateRows: "auto auto 1fr auto",
		height: "100%",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.line, [HOVER]: { default: color.line, ":hover": color.lineStrong } },
		borderRadius: "0.875rem",
		overflow: "clip",
		backgroundColor: color.panel,
		boxShadow: { default: null, [HOVER]: { default: null, ":hover": elevation.raised } },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: `${motion.fast}, ${motion.enter}`,
		transitionTimingFunction: `${motion.ease}, ${motion.easeOut}`,
	},
	bar: {
		display: "flex",
		alignItems: "center",
		gap: "0.5rem",
		minHeight: "2.75rem",
		paddingBlock: "0.375rem",
		paddingInlineStart: "0.875rem",
		paddingInlineEnd: "0.625rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.raised,
		color: color.fg,
		textDecoration: "none",
		touchAction: "manipulation",
		outlineOffset: { default: null, ":focus-visible": "-2px" },
	},
	icon: { flexShrink: 0, color: color.muted },
	// a long name wraps rather than losing its end
	name: { flexGrow: 1, flexShrink: 1, flexBasis: "0%", minWidth: 0, overflowWrap: "anywhere", fontSize: "0.875rem", fontWeight: weight.semibold, lineHeight: leading.label },
	open: {
		display: "inline-flex",
		flexShrink: 0,
		alignItems: "center",
		gap: "0.25rem",
		paddingBlock: "0.25rem",
		paddingInline: "0.5rem",
		borderRadius: "0.375rem",
		backgroundColor: { default: null, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, [stylex.when.ancestor(":hover")]: { default: color.muted, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontSize: "0.75rem",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	// arrows point the other way in right-to-left text
	arrow: { scale: { default: null, ":dir(rtl)": "-1 1" } },
	// each card lays out and paints on its own
	window: {
		containerType: "inline-size",
		contain: "strict",
		aspectRatio: "1200 / 750",
		overflow: "hidden",
		backgroundColor: color.panel,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	scale: {
		width: "1200px",
		height: "750px",
		transformOrigin: { default: "0 0", ":dir(rtl)": "100% 0" },
		transform: "scale(var(--fit, .375))",
		marginInlineStart: { default: null, ":dir(rtl)": "auto" },
	},
	description: {
		alignSelf: "start",
		marginTop: "0.75rem",
		marginInline: "0.875rem",
		marginBottom: "0.875rem",
		color: color.muted,
		fontSize: "0.8125rem",
		lineHeight: leading.body,
		display: "-webkit-box",
		WebkitLineClamp: 2,
		WebkitBoxOrient: "vertical",
		overflow: "hidden",
	},
	docs: {
		justifySelf: "start",
		display: "inline-flex",
		alignItems: "center",
		gap: "0.25rem",
		marginTop: 0,
		marginInline: "0.875rem",
		marginBottom: "0.875rem",
		borderRadius: { default: null, ":focus-visible": "0.25rem" },
		color: color.fg,
		fontSize: "0.8125rem",
		fontWeight: weight.medium,
		textDecoration: { default: "none", [HOVER]: { default: "none", ":hover": "underline" } },
	},
})

const steps: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

const AppCard = <M>(h: Html.H<M>, app: LandingApp, heading: "h3", wake: Wake) =>
	h.li.key(app.slug).children(
		h.article.attrs({ "aria-labelledby": `card-${app.slug}`, ...sx(cards.card) }).children(
			h.a.attrs({ href: previewHref(app.slug), ...sx(cards.bar, stylex.defaultMarker()) }).children(
				AppIcon(h, app.icon, 15, cards.icon),
				h[heading].attrs({ id: `card-${app.slug}`, ...sx(cards.name) }).children(app.name),
				hasTemplatePhone(app.slug) && NativeMark(h),
				h.span.attrs(sx(cards.open)).children("Open", Icon(h, "diagonal", 13, cards.arrow)),
			),
			h.div.attrs({ "data-fit": "card", ...sx(cards.window) }).children(
				h.div.attrs(sx(cards.scale)).children(
					AppIsland(h, { key: `card:${app.slug}`, props: { slug: app.slug, id: `card:${app.slug}`, wake } }),
				),
			),
			h.p.attrs(sx(cards.description)).children(app.template.description),
			h.a.attrs({ href: blockHref(app.slug), "aria-label": `${app.name} docs`, ...sx(cards.docs) }).children("Docs", Icon(h, "arrow", 13, cards.arrow)),
		),
	)

export const Landing = Html.component({
	name: "Landing",
	model: Schema.Struct({ active: Schema.String, visited: Schema.Array(Schema.String), pieces: Schema.Boolean, native: Schema.Boolean }),
	message: Message,
	restore: (model) => ({ ...model, pieces: false }),
	// every visited flagship stays bound, so switching back finds its app as it was left
	children: ($) => ({
		heroes: Component.childMany(AppIsland, {
			keys: $.model.visited.map(heroId),
			props: (key) => ({ slug: key.slice("hero:".length), id: key, wake: "now" as const }),
		}),
	}),
}).make({
	init: () => ({ active: first.slug, visited: [first.slug], pieces: false, native: false }),
	update: {
		ClickedTab: ($, { slug }) =>
			$.evolve({ active: slug, pieces: false, visited: (visited) => (visited.includes(slug) ? visited : [...visited, slug]) })
				.run(RevealTab.make({ id: tabId(slug) }).pipe(Command.asNoop)),
		PressedTabKey: ($, { key }) => {
			if (key === "Enter" || key === " ") return $.run(FocusElement.make({ selector: `[data-app-island="${heroId($.model.active)}"]` }).pipe(Command.asNoop))
			const index = flagships.findIndex(({ slug }) => slug === $.model.active)
			const next = key === "Home" ? 0 : key === "End" ? flagships.length - 1 : (index + (steps[key] ?? 0) + flagships.length) % flagships.length
			const slug = flagships[next]!.slug
			return $.evolve({ active: slug, pieces: false, visited: (visited) => (visited.includes(slug) ? visited : [...visited, slug]) })
				.run(FocusElement.make({ selector: `#${tabId(slug)}` }).pipe(Command.asNoop))
				.run(RevealTab.make({ id: tabId(slug) }).pipe(Command.asNoop))
		},
		PointedAtTab: ($, { slug }) => $.run(PreloadApp.make({ slug }).pipe(Command.asNoop)),
		ToggledPieces: ($, { open }) => $.evolve({ pieces: open }),
		PickedNative: ($, { native }) => $.evolve({ native }),
		PressedEscapeInApp: ($) => $.run(FocusElement.make({ selector: `#${tabId($.model.active)}` }).pipe(Command.asNoop)),
	},
	view: (h, { active, pieces, native }): View.Content<Message> => {
		const app = flagships.find(({ slug }) => slug === active) ?? first
		// the same app on Effect UI Native, drawn on a phone by the site build
		const hasNative = hasTemplatePhone(app.slug)
		const onNative = native && hasNative
		const platform = (value: boolean, label: string) =>
			h.button.key(label).attrs({ type: "button", "aria-pressed": `${value === onNative}`, ...sx(stage.platformOption, value === onNative && stage.platformOn) })
				.on("click", Message.PickedNative({ native: value })).children(label)
		const install = installCommandFor("npm", app.slug)
		const nativeInstall = installCommandFor("npm", `${app.slug}-native`)
		const host = (value: boolean, label: string) =>
			h.button.key(label).attrs({ type: "button", "aria-pressed": `${value === onNative}`, ...sx(hero.host, value === onNative && hero.hostOn) })
				.on("click", Message.PickedNative({ native: value })).children(label)
		const command = (value: string, shown: boolean) =>
			h.code.attrs({ translate: "no", "aria-hidden": shown ? undefined : "true", ...sx(hero.command, !shown && hero.away) }).children(h.span.attrs(sx(hero.prompt)).children("$"), value)
		const parts = piecesOf(app.template)
		return h.div.attrs(sx(hero.page)).onMount(NestHeadings({})).children(
			h.section.attrs({ "aria-labelledby": "hero-title", "data-landing": "hero", ...sx(hero.root) }).children(
				h.h1.attrs({ id: "hero-title", ...sx(hero.title) }).children("Components and app templates for Effect UI and Effect UI Native"),
				h.p.attrs(sx(hero.sub)).children(
					"Responsive on the web. Native on iOS and Android. One shared core.",
				),
				h.div.attrs({ "data-landing": "actions", ...sx(hero.actions) }).children(
					h.div.attrs(sx(hero.install)).children(
						hasNative && h.div.attrs({ role: "group", "aria-label": "Install for", ...sx(hero.hosts) }).children(host(false, "Web"), host(true, "Native")),
						h.div.attrs(sx(hero.commands)).children(command(install, !onNative), hasNative && command(nativeInstall, onNative)),
						CopyIcon(h, { key: "hero", props: { value: onNative ? nativeInstall : install, label: onNative ? "Copy the native install command" : "Copy the install command", round: true } }),
					),
					h.a.attrs({ href: "/docs", ...sx(pill.root, pill.primary, hero.start) }).children("Get started", Icon(h, "arrow", 15)),
				),
			),
			h.section.attrs({ "aria-label": "Live apps", ...sx(stage.root) }).children(
				h.div
					.attrs({ role: "tablist", "aria-label": "Apps", "data-landing": "tabs", ...sx(stage.tabs) })
					.onMount(PreloadFlagships({}))
					.on("keydown", ({ key, alt, ctrl, meta }) =>
						alt || ctrl || meta || !(key in steps || key === "Home" || key === "End" || key === "Enter" || key === " ") ? undefined : Message.PressedTabKey({ key }),
					{ preventDefault: true })
					.children(flagships.map(({ slug, name, icon }) =>
						h.button.key(slug)
							.attrs({
								type: "button",
								role: "tab",
								id: tabId(slug),
								...sx(stage.tab, slug === active && stage.selected),
								"aria-selected": `${slug === active}`,
								"aria-controls": "app-stage",
								tabindex: slug === active ? "0" : "-1",
							})
							.on("click", Message.ClickedTab({ slug }))
							.on("pointerenter", Message.PointedAtTab({ slug }))
							.on("focus", Message.PointedAtTab({ slug }))
							.children(AppIcon(h, icon, 16), h.span.children(name)))),
				h.div.attrs({ id: "app-stage", role: "tabpanel", "aria-labelledby": tabId(app.slug), "data-landing": "stage", ...sx(stage.frame) }).children(
					h.div.attrs(sx(stage.bar)).children(
						h.div.attrs(sx(stage.title)).children(
							h.strong.attrs(sx(stage.name)).children(app.name),
							h.span.attrs({ title: app.template.description, ...sx(stage.tagline) }).children(app.tagline),
						),
						h.div.attrs(sx(stage.actions)).children(
							hasNative && h.div.attrs({ role: "group", "aria-label": "Show on", ...sx(stage.platform) }).children(platform(false, "Web"), platform(true, "Native")),
							PopoverTrigger(h, { target: "app-pieces", style: stage.action })
								.attrs({ "aria-expanded": `${pieces}` })
								.children("Pieces", h.span.attrs(sx(stage.count)).children(String(parts.length))),
							Popover(h, {
								id: "app-pieces",
								open: pieces,
								onOpenChange: (open) => Message.ToggledPieces({ open }),
								side: "bottom", align: "end",
								label: `What ${app.name} is built from`,
								style: stage.pieces,
								children: [
									h.p.attrs(sx(stage.piecesHead)).children(`${app.name} is built from ${parts.length} pieces`),
									h.ul.attrs(sx(stage.piecesList)).children(parts.map((piece) =>
										h.li.key(piece.slug).children(h.a.attrs({ href: piece.href, ...sx(stage.piece) }).children(piece.title)))),
								],
							}),
							h.a.attrs({ href: blockHref(app.slug), "aria-label": `${app.name} docs`, ...sx(stage.action) }).children("Docs"),
							h.a.attrs({ href: previewHref(app.slug), ...sx(stage.action, stage.primary) }).children("Open full app", Icon(h, "diagonal", 13)),
						),
					),
					h.div.attrs(sx(stage.hosts)).children(
						h.div.attrs({ "data-fit": "stage", ...sx(stage.window, hasNative && stage.paired, onNative && stage.away) }).onMount(LeaveOnEscape({})).children(
							h.div.attrs(sx(stage.scale, hasNative && stage.pairedScale)).children(
								h.children.heroes(heroId(app.slug)),
							),
						),
						hasNative && h.div.attrs(sx(stage.native, !onNative && stage.nativeAway)).children(
							SmallPhone(h, app.slug, true),
							h.p.attrs(sx(stage.caption)).children("Real native code, running live"),
						),
					),
				),
				h.p.attrs(sx(stage.hint)).children(
					"Press ", h.kbd.attrs(sx(stage.key)).children("Enter"), " on a tab to use the app with the keyboard, and ", h.kbd.attrs(sx(stage.key)).children("Esc"), " to leave it.",
				),
			),
			h.section.attrs({ "aria-labelledby": "core-title", ...sx(core.root) }).children(
				h.div.attrs(sx(core.text)).children(
					h.h2.attrs({ id: "core-title", ...sx(cards.title) }).children("One core, two hosts"),
					h.p.attrs(sx(cards.sub)).children(
						"The model, messages and update live in one core file. The web view draws it in the DOM, responsive from phone to desktop; the native view draws it with native views in Expo or any React Native app.",
					),
				),
				h.div.attrs(sx(core.code)).children(CodeLines(h, { lines: coreLines, lang: "ts", numbers: false, label: "One core with a web and a native view" })),
			),
			h.section.attrs({ "aria-labelledby": "every-app-title", ...sx(cards.root) }).children(
				h.div.attrs(sx(cards.head)).children(
					h.div.attrs(sx(cards.headText)).children(
						h.h2.attrs({ id: "every-app-title", ...sx(cards.title) }).children("More templates"),
						h.p.attrs(sx(cards.sub)).children("Each installs with its pages, sample data and agent tools."),
					),
				),
				h.ul.attrs({ "data-landing": "grid", ...sx(cards.grid) }).onMount(LoadStills({})).children(moreApps.map((app) => AppCard(h, app, "h3", "still"))),
			),
		)
	},
})
