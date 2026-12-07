import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Consent, CookieConsent } from "../../../../src/CookieConsent.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"
import { categories } from "./categories.ts"

const styles = stylex.create({
	// a page of its own: the notice sits at this frame's bottom corner, as it would the window's
	page: {
		position: "relative",
		transform: "translateZ(0)",
		display: "grid",
		alignContent: "start",
		gap: space.md,
		inlineSize: "min(100%, 44rem)",
		minBlockSize: "26rem",
		padding: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.app,
		overflow: "hidden",
		fontSize: font.sm,
		color: color.fg,
	},
	heading: { margin: 0, fontSize: font.lg, fontWeight: 600 },
	muted: { margin: 0, color: color.muted },
	footer: { display: "flex", flexWrap: "wrap", columnGap: space.lg, alignItems: "center" },
	link: {
		minBlockSize: { default: null, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		font: "inherit",
		textDecoration: "underline",
		cursor: "pointer",
	},
})

const Message = UiSchema.TaggedEnum({ Saved: { value: Consent }, Opened: {}, Closed: {}, Forgot: {} })

export const ShopConsent = Html.component({
	name: "ShopConsent",
	model: Schema.Struct({ consent: Schema.NullOr(Consent), open: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ consent: null, open: false }),
	update: {
		Saved: ($, { value }) => $.evolve({ consent: value, open: false }),
		Opened: ($) => $.evolve({ open: true }),
		Closed: ($) => $.evolve({ open: false }),
		Forgot: ($) => $.evolve({ consent: null, open: false }),
	},
	view: (h, { consent, open }) =>
		h.div.attrs(sx(styles.page)).children(
			h.h3.attrs(sx(styles.heading)).children("Harbor & Hearth"),
			h.p.attrs({ role: "status", ...sx(styles.muted) }).children(
				consent === null
					? "No choice stored yet."
					: `Allowed: ${categories.filter((c) => consent[c.id] === true).map((c) => c.label).join(", ")}.`,
			),
			h.div.attrs(sx(styles.footer)).children(
				h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", Message.Opened()).disabled(consent === null).children("Cookie settings"),
				h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", Message.Forgot()).disabled(consent === null).children("Forget my choice"),
			),
			CookieConsent(h, {
				key: "consent",
				props: { categories, value: consent, open, policyHref: "#cookies" },
				onEmit: { RequestedChange: ({ value }) => Message.Saved({ value }), RequestedClose: () => Message.Closed() },
			}),
		),
})

export const example = { title: "A first visit", description: "Reject all and Accept all weigh the same. Customize lists each kind; Cookie settings brings the choices back." }
