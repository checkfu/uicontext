import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Consent, consentFor, CookieConsent } from "../../../../src/CookieConsent.ts"
import { categories } from "./categories.ts"

const Message = UiSchema.TaggedEnum({ Saved: { value: Consent } })

// the same choices on a privacy settings page, always showing
export const PrivacySettings = Html.component({
	name: "PrivacySettings",
	model: Schema.Struct({ consent: Consent }),
	message: Message,
}).make({
	init: () => ({ consent: consentFor(categories, false) }),
	update: { Saved: ($, { value }) => $.evolve({ consent: value }) },
	view: (h, { consent }) =>
		CookieConsent(h, {
			key: "privacy",
			props: { categories, value: consent, inline: true, id: "privacy-cookies" },
			onEmit: { RequestedChange: ({ value }) => Message.Saved({ value }), RequestedClose: () => undefined },
		}),
})

export const example = { title: "On a settings page", description: "`inline` puts the choices in the page, always showing.", order: 1 }
