import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import type { Fulfillment, Payment } from "../domain/Store.ts"
import { href, StoreRoute } from "../routes.ts"
import { shopper } from "../services/seed.ts"
import { formatTime } from "../../../domain/Time.ts"

// The account's frame: a greeting and the three places a shopper goes after buying (orders,
// addresses, returns), as links, so each has its own URL and Back works between them. Status pills
// say where an order stands in the words a shopper uses.

const styles = stylex.create({
	page: { containerType: "inline-size", inlineSize: "100%", maxInlineSize: 960, marginInline: "auto", boxSizing: "border-box", paddingInline: { default: space.lg, "@container (min-width: 600px)": 40 }, paddingBlockStart: space.xxl, display: "grid", gap: space.xxl },
	head: { display: "grid", gap: space.lg },
	hello: { margin: 0, fontSize: 30, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: "-0.03em" },
	email: { margin: 0, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	tabs: { display: "flex", gap: space.xs, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, overflowX: "auto", scrollbarWidth: "none" },
	tab: {
		position: "relative", display: "inline-flex", alignItems: "center", blockSize: `calc(${density.control} + 12px)`, paddingInline: space.md, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textDecoration: "none",
		fontSize: font.sm, fontWeight: weight.medium, whiteSpace: "nowrap", outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2, borderRadius: `calc(${corner.control} - 2px)`,
		transitionProperty: "color", transitionDuration: motion.fast,
	},
	tabOn: { color: color.fg, boxShadow: `inset 0 -2px 0 ${color.fg}` },
	pill: { display: "inline-flex", alignItems: "center", gap: space.xs, blockSize: 22, paddingInline: space.md, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.semibold, whiteSpace: "nowrap" },
	neutral: { backgroundColor: color.selected, color: color.fg },
	info: { backgroundColor: `color-mix(in srgb, ${color.info} 14%, ${color.panel})`, color: color.info },
	success: { backgroundColor: `color-mix(in srgb, ${color.success} 14%, ${color.panel})`, color: color.success },
	warning: { backgroundColor: `color-mix(in srgb, ${color.warning} 14%, ${color.panel})`, color: color.warning },
	danger: { backgroundColor: `color-mix(in srgb, ${color.danger} 12%, ${color.panel})`, color: color.danger },
})

export type Tone = "neutral" | "info" | "success" | "warning" | "danger"

export const Pill = <M>(h: Html.H<M>, label: string, tone: Tone) => h.span.attrs(sx(styles.pill, styles[tone])).children(label)

/** Where an order stands, for the shopper. */
export const shopperStatus = (f: Fulfillment): { readonly label: string; readonly tone: Tone } =>
	f === "unfulfilled" ? { label: "Processing", tone: "warning" } : f === "fulfilled" ? { label: "Packed", tone: "info" } : f === "in_transit" ? { label: "On its way", tone: "info" } : f === "delivered" ? { label: "Delivered", tone: "success" } : { label: "Canceled", tone: "neutral" }

/** Where an order stands, for the merchant. */
export const fulfillmentStatus = (f: Fulfillment): { readonly label: string; readonly tone: Tone } =>
	f === "unfulfilled" ? { label: "Unfulfilled", tone: "warning" } : f === "fulfilled" ? { label: "Fulfilled", tone: "info" } : f === "in_transit" ? { label: "In transit", tone: "info" } : f === "delivered" ? { label: "Delivered", tone: "success" } : { label: "Canceled", tone: "neutral" }

export const paymentStatus = (p: Payment): { readonly label: string; readonly tone: Tone } =>
	p === "authorized" ? { label: "Authorized", tone: "warning" } : p === "paid" ? { label: "Paid", tone: "neutral" } : p === "partially_refunded" ? { label: "Partly refunded", tone: "info" } : p === "refunded" ? { label: "Refunded", tone: "neutral" } : { label: "Voided", tone: "neutral" }

export const AccountFrame = <M, const C extends ReadonlyArray<View.Input<M, unknown>>>(h: Html.H<M>, current: "orders" | "addresses" | "returns", ...children: C) => {
	const tab = (id: typeof current, label: string, link: string) =>
		h.a.key(id).attrs({ href: link, "aria-current": id === current ? "page" : undefined, ...sx(styles.tab, id === current && styles.tabOn) }).children(label)
	return h.div.attrs(sx(styles.page)).children(
		h.header.attrs(sx(styles.head)).children(
			h.div.children(h.h1.attrs(sx(styles.hello)).children(`Hi, ${shopper.name.split(" ")[0]}`), h.p.attrs(sx(styles.email)).children(shopper.email)),
			h.nav.attrs({ "aria-label": "Your account", ...sx(styles.tabs) }).children(
				tab("orders", "Orders", href(StoreRoute.Account())),
				tab("addresses", "Addresses", href(StoreRoute.Addresses())),
				tab("returns", "Returns", href(StoreRoute.Returns())),
			),
		),
		...children,
	)
}

/** "Nov 30, 2026". */
export const day = (iso: string, locale = "en-US") => formatTime(new Date(iso), { locale }, { month: "short", day: "numeric", year: "numeric" })
/** "Nov 30, 3:45 PM". */
export const moment = (iso: string, locale = "en-US") => formatTime(new Date(iso), { locale }, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
