import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Consent, type ConsentCategory, CookieConsent } from "../../../../src/CookieConsent.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longUrl } from "../_shared/worst-data.ts"

const styles = stylex.create({ wrap: { display: "grid", gap: space.xl, inlineSize: "min(100%, 36rem)" } })

// a label with nowhere to break, a paragraph of a description, Arabic, a one-letter label, a kind
// with no description, and nine kinds in all
const categories: ReadonlyArray<ConsentCategory> = [
	{ id: "necessary", label: "Strictly necessary for security, sign-in, fraud prevention and load balancing", description: "These can't be turned off: without them you couldn't sign in, pay, or keep items in your cart between pages.", required: true },
	{ id: "word", label: germanLabel, description: longUrl },
	{ id: "prefs", label: "Preferences" },
	{ id: "analytics", label: "Analytics", description: "Counts visits, where they came from, how long they stayed and which pages they left from, so we can see which pages help and which don't, and fix the ones that don't. Nothing here is sold or shared with advertisers." },
	{ id: "ar", label: "ملفات تعريف الارتباط التسويقية", description: "تعرض إعلاناتنا على مواقع أخرى وتقيس فعاليتها." },
	{ id: "x", label: "X" },
	{ id: "video", label: "Embedded video", description: "Set by the video player when you press play." },
	{ id: "chat", label: "Support chat", description: "Keeps a chat open across pages." },
	{ id: "ab", label: "Experiments", description: "Tries two versions of a page to see which works better." },
]

const Message = UiSchema.TaggedEnum({ Saved: { value: Consent } })

export const CookieConsentWorstCase = Html.component({
	name: "CookieConsentWorstCase",
	model: Schema.Struct({ consent: Schema.NullOr(Consent) }),
	message: Message,
}).make({
	init: () => ({ consent: null }),
	update: { Saved: ($, { value }) => $.evolve({ consent: value }) },
	view: (h, { consent }) =>
		h.div.attrs(sx(styles.wrap)).children(
			CookieConsent(h, {
				key: "worst",
				props: {
					categories,
					value: consent,
					inline: true,
					id: "worst-cookies",
					title: "Cookies and similar technologies used by Northwind Industries Holdings and its partners",
				},
				onEmit: { RequestedChange: ({ value }) => Message.Saved({ value }), RequestedClose: () => undefined },
			}),
		),
})

export const example = { title: "Worst case" }
