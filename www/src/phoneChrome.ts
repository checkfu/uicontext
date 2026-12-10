import * as stylex from "@stylexjs/stylex"
import type { Html } from "effect/ui/html"
import { sx } from "../../src/Sx.ts"
import { tracking } from "../../src/tokens.stylex.ts"

// The phone's own parts around the app, as iOS or Android draws them: the frame's corners, the status
// bar with its clock and the camera's cutout, and the home indicator or gesture bar. The page is
// prerendered once, so both platforms' parts are in it and CSS shows the one on <html data-os>, which
// index.html sets before the first paint. They are a few boxes and paths; the Android font is fetched
// only when an Android phone shows.

const ANDROID = ":is([data-os=android] *)"
const TABLET = ":is([data-device=tablet] *)"
const DARK = ":is([data-appearance=dark] *)"

/** Shows a part on one platform only. */
export const whenOs = stylex.create({
	ios: { display: { default: "flex", [ANDROID]: "none" } },
	android: { display: { default: "none", [ANDROID]: "flex" } },
})

/**
 * The frame on each platform, and what the screen inside reads from it: the insets the app keeps
 * clear of and the system font (www/src/phone/css.ts reads `--native-*`).
 */
export const frameOs = stylex.create({
	root: {
		borderRadius: { default: "44px", [ANDROID]: "34px", [TABLET]: "28px", ":is([data-os=android] [data-device=tablet] *)": "20px" },
		boxShadow: {
			default: "0 0 0 8px #111, 0 0 0 9px rgb(127 127 127 / .25), 0 24px 60px rgb(0 0 0 / .18)",
			[ANDROID]: "0 0 0 6px #111, 0 0 0 7px rgb(127 127 127 / .25), 0 24px 60px rgb(0 0 0 / .18)",
		},
		"--native-top": { default: "47px", [TABLET]: "24px", ":is([data-os=android] [data-device=phone] *)": "32px" },
		"--native-bottom": { default: "34px", [TABLET]: "20px", ":is([data-os=android] [data-device] *)": "24px" },
		"--native-sans": { default: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif", [ANDROID]: "\"Roboto Native\", Roboto, sans-serif" },
	},
})

const bars = stylex.create({
	// fixed to the frame, which contains it, as an open modal on the screen is fixed to the screen: a contrast
	// check then weighs the bar's text against the modal under it, not against the screen's own canvas
	root: { position: "fixed", inset: 0, zIndex: 25, pointerEvents: "none", color: { default: "var(--native-bar, #000)", [DARK]: "var(--native-bar, #fff)" }, fontFamily: "var(--native-sans)" },
	status: {
		position: "absolute",
		top: 0,
		insetInline: 0,
		height: "var(--native-top)",
		alignItems: "center",
		justifyContent: "space-between",
		paddingInline: { default: "1.75rem", [TABLET]: "1.25rem" },
		// the clock and icons sit in the ears either side of the island
		paddingTop: { default: "0.25rem", [TABLET]: 0 },
		fontSize: { default: "15px", [TABLET]: "13px" },
		fontWeight: 600,
		fontVariantNumeric: "tabular-nums",
		letterSpacing: tracking.title,
	},
	statusAndroid: { paddingInline: "1.25rem", paddingTop: 0, fontSize: "14px", fontWeight: 500, letterSpacing: 0 },
	// iPhone's island and the Android camera's punch hole; a tablet's camera is in its bezel
	island: {
		display: { default: "block", [TABLET]: "none" },
		position: "absolute",
		top: "11px",
		insetInlineStart: "50%",
		width: "118px",
		height: "34px",
		marginInlineStart: "-59px",
		borderRadius: "17px",
		backgroundColor: "#000",
	},
	punch: { top: "10px", width: "12px", height: "12px", marginInlineStart: "-6px", borderRadius: "6px" },
	icons: { display: "flex", alignItems: "center", gap: "5px" },
	iconsAndroid: { gap: "3px" },
	// the home indicator, and Android's gesture handle
	handle: {
		position: "absolute",
		bottom: "8px",
		insetInlineStart: "50%",
		width: { default: "134px", [TABLET]: "200px" },
		height: "5px",
		translate: "-50% 0",
		borderRadius: "3px",
		backgroundColor: "currentColor",
	},
	handleAndroid: { bottom: "10px", width: "100px", height: "4px", borderRadius: "2px", opacity: 0.85 },
})

const path = <M>(h: Html.H<M>, d: string, opacity?: number) => h.path.attrs({ d, fill: "currentColor", ...(opacity === undefined ? {} : { opacity: String(opacity) }) })
const icon = <M>(h: Html.H<M>, width: number, height: number, view: string, ...paths: ReadonlyArray<ReturnType<typeof path<M>>>) =>
	h.svg.attrs({ viewBox: view, width: String(width), height: String(height) }).children(...paths)

/** The status bar over the screen and the bar at its foot, for both platforms; CSS shows one. */
export const SystemBars = <M>(h: Html.H<M>) =>
	h.div.attrs({ "aria-hidden": "true", ...sx(bars.root) }).children(
		h.div.attrs(sx(bars.status, whenOs.ios)).children(
			h.span.children("9:41"),
			h.span.attrs(sx(bars.island)),
			h.span.attrs(sx(bars.icons)).children(
				// signal, Wi-Fi, battery
				icon(h, 17, 11, "0 0 17 11", path(h, "M0 8a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1Zm4.5-2a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1ZM9 3.5a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1V10a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1ZM13.5 1a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1Z")),
				icon(h, 15, 11, "0 0 15 11", path(h, "M7.5 2.3a8.6 8.6 0 0 1 6 2.4.4.4 0 0 0 .5 0l1-1a.4.4 0 0 0 0-.6 10.9 10.9 0 0 0-15 0 .4.4 0 0 0 0 .6l1 1a.4.4 0 0 0 .5 0 8.6 8.6 0 0 1 6-2.4Zm0 3.3a5.3 5.3 0 0 1 3.6 1.4.4.4 0 0 0 .5 0l1-1a.4.4 0 0 0 0-.6 7.6 7.6 0 0 0-10.2 0 .4.4 0 0 0 0 .6l1 1a.4.4 0 0 0 .5 0 5.3 5.3 0 0 1 3.6-1.4Zm2 2.4a.4.4 0 0 0 0-.6 3 3 0 0 0-4 0 .4.4 0 0 0 0 .6l1.7 1.8a.4.4 0 0 0 .6 0Z")),
				icon(h, 25, 12, "0 0 25 12",
					path(h, "M3.5 0h15A3.5 3.5 0 0 1 22 3.5v5a3.5 3.5 0 0 1-3.5 3.5h-15A3.5 3.5 0 0 1 0 8.5v-5A3.5 3.5 0 0 1 3.5 0Zm0 1A2.5 2.5 0 0 0 1 3.5v5A2.5 2.5 0 0 0 3.5 11h15A2.5 2.5 0 0 0 21 8.5v-5A2.5 2.5 0 0 0 18.5 1ZM23 4a1.5 2 0 0 1 0 4Z", 0.4),
					path(h, "M3.5 2h15A1.5 1.5 0 0 1 20 3.5v5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 2 8.5v-5A1.5 1.5 0 0 1 3.5 2Z")),
			),
		),
		h.div.attrs(sx(bars.status, bars.statusAndroid, whenOs.android)).children(
			h.span.children("9:41"),
			h.span.attrs(sx(bars.island, bars.punch)),
			h.span.attrs(sx(bars.icons, bars.iconsAndroid)).children(
				// Wi-Fi, signal, battery
				icon(h, 16, 16, "0 0 24 24", path(h, "M12 20.5 1 8.6C4 5.9 7.9 4.3 12 4.3s8 1.6 11 4.3Z")),
				icon(h, 15, 15, "0 0 24 24", path(h, "M2 22 22 2v20Z")),
				icon(h, 16, 16, "0 0 24 24", path(h, "M9 4h1.5V2.5h3V4H15a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z")),
			),
		),
		h.span.attrs(sx(bars.handle, whenOs.ios)),
		h.span.attrs(sx(bars.handle, bars.handleAndroid, whenOs.android)),
	)
