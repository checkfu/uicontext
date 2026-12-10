import { Command, Component, Mount, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Queue, Schema, Stream } from "effect"
import { sx } from "../../src/Sx.ts"
import * as stylex from "@stylexjs/stylex"
import { whenAppearance } from "./appearance.ts"
import { lineTabs } from "./controls.ts"
import { stage } from "./stage.ts"
import { frameOs, SystemBars, whenOs } from "./phoneChrome.ts"
import { shotName, shotsBase, shotsReady } from "./deviceCaptures.ts"
import { color, leading, weight } from "../../src/tokens.stylex.ts"

const phoneScreen = stylex.create({
	// the frame holds the system bars, which are fixed to it
	bars: { contain: "layout paint" },
	half: { position: "absolute", inset: 0 },
	// the live app over the drawing, once it runs
	live: { position: "absolute", inset: 0 },
	// the frame at its size in points, scaled down to fit when the stage is narrower
	// a capture from a simulator or an emulator: the frame keeps the phone's height and takes about a
	// real screen's proportions, so the layout holds still
	device: { width: "auto", aspectRatio: "9 / 19.5" },
	shotOs: { height: "100%" },
	shot: { width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" },
	box: { position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", justifyItems: "center", width: "100%" },
	tablet: { width: "768px", maxWidth: "none", height: "1024px", transformOrigin: "top left" },
	controls: { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: "1rem", marginBottom: "1rem" },
	controlsBare: { marginBottom: "0.75rem" },
	sizes: { borderBottomWidth: 0 },
	// between Phone | Tablet and iOS | Android
	divider: { width: 1, height: "1rem", backgroundColor: color.line },
	column: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", justifyItems: "center", width: "100%", minWidth: 0, color: color.fg },
	bare: { width: "100%", minWidth: 0 },
	room: (scale: number) => ({ width: `${360 * scale}px`, height: `${640 * scale}px`, marginBlock: `${8 * scale}px` }),
	scaled: (scale: number) => ({ scale: String(scale) }),
	origin: { width: "360px", transformOrigin: { default: "0 0", ":dir(rtl)": "100% 0" } },
})

const HOVER = "@media (hover: hover) and (pointer: fine)"
const ANDROID = ":is([data-os=android] *)"
// the platform shown, from the first paint, before the page runs and sets aria-pressed
const osTab = stylex.create({
	ios: { color: { default: color.fg, [ANDROID]: color.muted, [HOVER]: { default: color.fg, [ANDROID]: color.muted, ":hover": color.fg } } },
	android: { color: { default: color.muted, [ANDROID]: color.fg, [HOVER]: { default: color.muted, [ANDROID]: color.fg, ":hover": color.fg } } },
})

const mark = stylex.create({
	root: {
		flexShrink: 0,
		paddingBlock: "0.0625rem",
		paddingInline: "0.375rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "999px",
		color: color.muted,
		fontSize: "0.6875rem",
		fontWeight: weight.medium,
		lineHeight: leading.label,
		whiteSpace: "nowrap",
	},
})

/** On a card whose piece or template ships for the web and also has an Effect UI Native view. */
export const NativeMark = <M>(h: Html.H<M>) => h.span.attrs({ title: "Ships for the web, and natively for iOS and Android", ...sx(mark.root) }).children("Web + Native")

// A piece's native view on a phone. The site build draws each one (scripts/phones.ts) to a static
// file holding its light and dark screen: the first paint, and what shows if the app can't run.
// Then the page runs the real native view live in the frame (./phone/live.ts), loaded only here.
// `bun run dev` and the build both draw them; without that, no piece has a Native tab.

const listed = import.meta.glob<ReadonlyArray<string>>("./generated/phones.json", { eager: true, import: "default" })
const phones = new Set(Object.values(listed)[0] ?? [])
const listedTemplates = import.meta.glob<ReadonlyArray<string>>("./generated/phone-templates.json", { eager: true, import: "default" })
const templatePhones = new Set(Object.values(listedTemplates)[0] ?? [])

/** Whether the build drew `slug` on a phone. */
export const hasPhone = (slug: string) => phones.has(slug)

/** Whether the build drew template `slug`'s native app. */
export const hasTemplatePhone = (slug: string) => templatePhones.has(slug)

const Size = Schema.Literals(["phone", "tablet"])
type Size = typeof Size.Type
const Os = Schema.Literals(["ios", "android"])
type Os = typeof Os.Type

const sizes: Readonly<Record<Size, { readonly width: number; readonly height: number }>> = { phone: { width: 360, height: 640 }, tablet: { width: 768, height: 1024 } }
// the status bar's height, which the screen keeps clear, and the home indicator's or gesture bar's,
// which a safe area keeps clear; phoneChrome.ts draws the same
const insets: Readonly<Record<Os, Readonly<Record<Size, { readonly top: number; readonly bottom: number }>>>> = {
	ios: { phone: { top: 47, bottom: 34 }, tablet: { top: 24, bottom: 20 } },
	android: { phone: { top: 32, bottom: 24 }, tablet: { top: 24, bottom: 24 } },
}

const schemeNow = () => (document.documentElement.dataset["appearance"] === "dark" ? "dark" : "light")

/** The reader's platform for every phone on the site: on <html data-os>, which index.html sets first. */
export const osKey = "uicontext-phone-os"
/** `?textScale=1.4` in the page's URL: the phone runs at that system text size, to check large text */
const textScaleNow = (): { readonly fontScale?: number } => {
	const scale = Number(new URLSearchParams(location.search).get("textScale"))
	return Number.isFinite(scale) && scale >= 0.8 && scale <= 3.2 ? { fontScale: scale } : {}
}
const osNow = (): Os => (document.documentElement.dataset["os"] === "android" ? "android" : "ios")

const PickOs = Command.make("Phone/PickOs", { args: { os: Os } }, ({ os }) =>
	Effect.sync(() => {
		document.documentElement.dataset["os"] = os
		try { localStorage.setItem(osKey, os) } catch { /* the choice still holds in this tab */ }
	}),
)

/**
 * Fills the phone with its drawing, then runs the app live over it as the site's platform. The live
 * app follows the page's appearance, the platform and the frame's size; the drawing stays under it,
 * as the fallback. A new platform starts the app again, as a different phone would.
 */
const ShowPhone = Mount.make(
	"Phone.Show",
	{ args: { src: Schema.String, slug: Schema.String, template: Schema.Boolean, size: Size } },
	(box: HTMLElement, first, changes) =>
		Effect.gen(function* () {
			// a phone kept out of view (the landing's narrow stage shows one host at a time) waits to be shown
			yield* Effect.callback<void>((resume) => {
				if (box.offsetWidth > 0) return resume(Effect.void)
				const shown = new ResizeObserver(() => {
					if (box.offsetWidth === 0) return
					shown.disconnect()
					resume(Effect.void)
				})
				shown.observe(box)
				return Effect.sync(() => shown.disconnect())
			})
			const frame = box.firstElementChild as HTMLElement
			const [light, dark, screen] = [...frame.children] as Array<HTMLElement>
			const drawing = yield* Effect.promise(() => fetch(first.src).then((response) => (response.ok ? response.text() : "")).catch(() => ""))
			// the dev server answers a missing file with the site's page
			const drawn = drawing.startsWith("<!--phone-->")
			if (drawn && light !== undefined && dark !== undefined) {
				const drawn = document.createElement("template")
				drawn.innerHTML = drawing
				light.innerHTML = drawn.content.querySelector(".when-light")?.innerHTML ?? ""
				dark.innerHTML = drawn.content.querySelector(".when-dark")?.innerHTML ?? ""
			}
			if (light === undefined || dark === undefined || screen === undefined) return
			const live = yield* Effect.promise(() => import("./phone/live.ts").catch(() => undefined))
			if (live === undefined || (!first.template && !live.hasDemo(first.slug))) {
				if (!drawn) {
					screen.style.cssText += ";display:grid;place-content:center"
					screen.textContent = "Couldn’t load the phone. Reload to retry."
				}
				return
			}
			let size = first.size
			let os = osNow()
			let app: Awaited<ReturnType<typeof live.startTemplate>>
			// the newest start wins over a slower one still loading
			let run = 0
			const start = async () => {
				const mine = ++run
				app?.dispose()
				app = undefined
				const options = { scheme: schemeNow(), os, ...sizes[size], ...insets[os][size], ...textScaleNow() } as const
				const next = first.template ? await live.startTemplate(first.slug, screen, options).catch(() => undefined) : live.startPiece(first.slug, screen, options)
				if (mine !== run) return next?.dispose()
				app = next
				if (app === undefined) {
					if (!drawn) {
						screen.style.cssText += ";display:grid;place-content:center"
						screen.textContent = "Couldn’t load the phone. Reload to retry."
					}
					return
				}
				box.setAttribute("data-live", "")
				light.style.visibility = dark.style.visibility = "hidden"
				fit()
			}
			frame.setAttribute("role", "group")
			frame.setAttribute("aria-label", "The native app, running in the page")
			// the frame's size in points as it fits the stage
			const fit = () => {
				const room = (box.parentElement?.clientWidth ?? 0) - 24
				const { width, height } = sizes[size]
				const scale = size === "tablet" && room > 0 ? Math.min(1, room / width) : 1
				frame.style.transform = scale === 1 ? "" : `scale(${scale})`
				box.style.width = size === "tablet" ? `${width * scale}px` : ""
				box.style.height = size === "tablet" ? `${height * scale}px` : ""
				box.style.justifyItems = size === "tablet" ? "start" : ""
				app?.resize(frame.offsetWidth || width, frame.offsetHeight || height, insets[os][size])
			}
			// the page's appearance and platform
			const page = new MutationObserver(() => {
				if (osNow() !== os) {
					os = osNow()
					void start()
				} else app?.setScheme(schemeNow())
			})
			page.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance", "data-os"] })
			const resized = new ResizeObserver(fit)
			resized.observe(box.parentElement ?? box)
			yield* Effect.addFinalizer(() =>
				Effect.sync(() => {
					run++
					page.disconnect()
					resized.disconnect()
					app?.dispose()
				}))
			yield* Effect.promise(start)
			yield* Stream.runForEach(changes, (next) =>
				Effect.sync(() => {
					size = next.size
					fit()
				}))
		}).pipe(Effect.scoped, Effect.as(Component.noop)),
)

/** Reports the site's platform now and each time it changes, on this page or another tab's. */
const WatchOs = Mount.makeStream("Phone.WatchOs", {}, () =>
	Stream.callback<Os>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const report = () => Queue.offerUnsafe(queue, osNow())
				report()
				const watch = new MutationObserver(report)
				watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-os"] })
				// another tab's choice, so its phones and these agree
				const stored = (event: StorageEvent) => {
					if (event.key !== osKey || (event.newValue !== "ios" && event.newValue !== "android")) return
					document.documentElement.dataset["os"] = event.newValue
				}
				addEventListener("storage", stored)
				return () => {
					watch.disconnect()
					removeEventListener("storage", stored)
				}
			}),
			(stop) => Effect.sync(stop),
		),
	).pipe(Stream.map((os) => Message.ChangedOs({ os }))),
)

const Showing = Schema.Literals(["live", "device"])
const Message = UiSchema.TaggedEnum({ PickedSize: { size: Size }, PickedOs: { os: Os }, ChangedOs: { os: Os }, PickedShowing: { showing: Showing } })

/** The stage with the phone on it, as iOS or Android; a template's also has a tablet. */
const PhoneOnStage = Html.component({
	name: "PhoneStage",
	props: Schema.Struct({
		slug: Schema.String,
		template: Schema.Boolean,
		/** the phone alone, with no stage around it */
		bare: Schema.Boolean,
		/** the phone's size against its size in points, holding that room in the layout; a tablet fits its room */
		scale: Schema.Number,
		/** Phone and Tablet, for a template */
		devices: Schema.Boolean,
	}),
	model: Schema.Struct({ size: Size, os: Os, showing: Showing }),
	message: Message,
}).make({
	init: () => ({ size: "phone" as const, os: "ios" as const, showing: "live" as const }),
	update: {
		PickedSize: ($, { size }) => $.evolve({ size }),
		PickedShowing: ($, { showing }) => $.evolve({ showing }),
		// every phone on the site follows, through <html data-os>
		PickedOs: ($, { os }) => $.evolve({ os }).run(PickOs.make({ os }).pipe(Command.asNoop)),
		ChangedOs: ($, { os }) => $.evolve({ os }),
	},
	view: (h, { size, os, showing }) => {
		const { slug, template, bare, scale, devices } = h.props
		// a template's phone can show a capture from a real simulator or emulator; the images load only once asked for
		const captured = shotsReady && template && devices && size === "phone"
		const real = captured && showing === "device"
		const src = template ? `/phone/templates/${slug}.html` : `/phone/${slug}.html`
		const pick = (option: Size, label: string) =>
			h.button.key(option).attrs({ type: "button", "aria-pressed": `${option === size}`, ...sx(lineTabs.tab) }).on("click", Message.PickedSize({ size: option })).children(label)
		const platform = (option: Os, label: string) =>
			h.button.key(option).attrs({ type: "button", "aria-pressed": `${option === os}`, ...sx(lineTabs.tab, osTab[option]) }).on("click", Message.PickedOs({ os: option })).children(label)
		const show = (option: typeof Showing.Type, label: string) =>
			h.button.key(option).attrs({ type: "button", "aria-pressed": `${option === showing}`, ...sx(lineTabs.tab) }).on("click", Message.PickedShowing({ showing: option })).children(label)
		const shot = (on: Os, look: "light" | "dark") =>
			h.div.key(`${on}:${look}`).attrs(sx(whenOs[on], phoneScreen.shotOs)).children(
				h.img.attrs({
					src: `${shotsBase}/${shotName(slug, on, look)}`,
					alt: `The app on ${on === "ios" ? "an iOS simulator" : "an Android emulator"}, ${look}`,
					loading: "lazy",
					decoding: "async",
					...sx(whenAppearance[look], phoneScreen.shot),
				}),
			)
		const device = h.div.key(`device:${slug}`).attrs(sx(phoneScreen.box)).children(
			h.div.attrs(sx(stage.phoneFrame, frameOs.root, phoneScreen.device)).children(shot("ios", "light"), shot("ios", "dark"), shot("android", "light"), shot("android", "dark")),
		)
		const box = real ? device : h.div.key(`phone:${slug}`).attrs(sx(phoneScreen.box)).onMount(ShowPhone({ src, slug, template, size })).children(
			h.div.attrs({ role: "img", "aria-label": "The native app on a phone", ...sx(stage.phoneFrame, frameOs.root, phoneScreen.bars, size === "tablet" && phoneScreen.tablet) }).children(
				h.div.attrs(sx(whenAppearance.light, phoneScreen.half)),
				h.div.attrs(sx(whenAppearance.dark, phoneScreen.half)),
				h.div.attrs(sx(phoneScreen.live)),
				SystemBars(h),
			),
		)
		// a phone drawn smaller keeps the room it takes up; a tablet scales itself to its room
		const scaled = scale === 1 || size === "tablet" ? box : h.div
			.attrs({ "data-small-target": "the phone drawn smaller than life; its targets are full size on a device", ...sx(phoneScreen.room(scale)) })
			.children(h.div.attrs(sx(phoneScreen.origin, phoneScreen.scaled(scale))).children(box))
		return h.div.attrs({ "data-copy-skip": "", "data-device": size, ...sx(!bare && stage.root, !bare && stage.top, !bare && stage.phone, bare && phoneScreen.bare) }).children(
			h.div.attrs(sx(phoneScreen.column)).children(
				h.div.attrs(sx(phoneScreen.controls, bare && phoneScreen.controlsBare)).children(
					template && devices ? h.div.attrs({ role: "group", "aria-label": "Device", ...sx(lineTabs.row, phoneScreen.sizes) }).children(pick("phone", "Phone"), pick("tablet", "Tablet")) : null,
					template && devices ? h.span.attrs({ "aria-hidden": "true", ...sx(phoneScreen.divider) }) : null,
					h.div.attrs({ role: "group", "aria-label": "Platform", ...sx(lineTabs.row, phoneScreen.sizes) }).onMount(WatchOs({})).children(platform("ios", "iOS"), platform("android", "Android")),
					captured ? h.div.attrs({ role: "group", "aria-label": "Showing", ...sx(lineTabs.row, phoneScreen.sizes) }).children(show("live", "Live"), show("device", "Real device")) : null,
				),
				scaled,
			),
		)
	},
})

/**
 * The stage with `slug`'s native view on it: a piece's demo screen, or a template's app, with Phone
 * and Tablet. `bare` draws it alone, with no stage around it, at `scale`; `devices` keeps the switch.
 */
export const PhoneStage = <M>(h: Html.H<M>, slug: string, template = false, bare = false, scale = 1, devices = !bare) =>
	PhoneOnStage(h, { key: `phone:${template ? "template" : "piece"}:${bare ? `bare:${scale}:` : ""}${slug}`, props: { slug, template, bare, scale, devices } })

// The web view and its native view, side by side once the pair has room, else the phone under it. A
// template's phone is drawn at four fifths of its size beside a wide preview; a piece's at three
// fifths, beside its demo in a component page's column. A tablet always goes under the web view.
const TABLET = ":has([data-device=tablet])"
const pairs = {
	template: { scale: 0.8, side: "@container (min-width: 50rem)" },
	piece: { scale: 0.6, side: "@container (min-width: 40rem)" },
} as const

const pair = stylex.create({
	frame: { containerType: "inline-size", minWidth: 0 },
	grid: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0 },
	template: { gridTemplateColumns: { default: "minmax(0, 1fr)", [pairs.template.side]: { default: "minmax(0, 1fr) 20rem", [TABLET]: "minmax(0, 1fr)" } } },
	piece: { gridTemplateColumns: { default: "minmax(0, 1fr)", [pairs.piece.side]: { default: "minmax(0, 1fr) 15rem", [TABLET]: "minmax(0, 1fr)" } } },
	web: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0 },
	native: {
		display: "grid",
		alignContent: "center",
		justifyItems: "center",
		gap: "0.75rem",
		minWidth: 0,
		paddingBlock: "1.25rem",
		paddingInline: "1rem",
		borderTopStyle: "solid",
		borderTopColor: color.line,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		backgroundColor: color.raised,
	},
	templateNative: {
		borderTopWidth: { default: 1, [pairs.template.side]: { default: 0, [stylex.when.ancestor(TABLET)]: 1 } },
		borderInlineStartWidth: { default: 0, [pairs.template.side]: { default: 1, [stylex.when.ancestor(TABLET)]: 0 } },
	},
	pieceNative: {
		borderTopWidth: { default: 1, [pairs.piece.side]: 0 },
		borderInlineStartWidth: { default: 0, [pairs.piece.side]: 1 },
	},
	caption: { color: color.muted, fontSize: "0.75rem", textAlign: "center" },
})

/** `slug`'s native view on a phone at four fifths of its size, with no stage around it. */
export const SmallPhone = <M>(h: Html.H<M>, slug: string, template = false) => PhoneStage(h, slug, template, true, 0.8, false)

/** The web view and, beside it or under it when there's no room, the same piece's native view on a phone. */
export const WithNative = <M>(h: Html.H<M>, web: View.Content<M>, slug: string, template = false) =>
	h.div.attrs(sx(pair.frame)).children(
		h.div.attrs({ ...sx(pair.grid, template ? pair.template : pair.piece, stylex.defaultMarker()) }).children(
			h.div.attrs(sx(pair.web)).children(web),
			h.div.attrs({ "data-copy-skip": "", ...sx(pair.native, template ? pair.templateNative : pair.pieceNative) }).children(
				PhoneStage(h, slug, template, true, template ? pairs.template.scale : pairs.piece.scale, template),
				h.p.attrs(sx(pair.caption)).children(template ? "Real native code, live or on a device" : "Real native code, running live"),
			),
		),
	)
