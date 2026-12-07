import type { Html } from "effect/ui/html"
import { type Consent, CookieConsent } from "../../../../src/CookieConsent.ts"

export const Notice = <M>(h: Html.H<M>, consent: Consent | null, open: boolean, save: (value: Consent) => M, close: () => M) =>
	CookieConsent(h, {
		props: {
			categories: [
				{ id: "necessary", label: "Necessary", required: true },
				{ id: "analytics", label: "Analytics", description: "Count visits so we know which pages help." },
			],
			value: consent,
			open,
			policyHref: "/legal/cookies",
		},
		onEmit: { RequestedChange: ({ value }) => save(value), RequestedClose: () => close() },
	})
