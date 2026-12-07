import type { ConsentCategory } from "../../../../src/CookieConsent.ts"

// the kinds of cookie a small shop sets
export const categories: ReadonlyArray<ConsentCategory> = [
	{ id: "necessary", label: "Necessary", description: "Keep you signed in, hold your cart and protect forms.", required: true },
	{ id: "preferences", label: "Preferences", description: "Remember your language and region." },
	{ id: "analytics", label: "Analytics", description: "Count visits so we know which pages help." },
	{ id: "marketing", label: "Marketing", description: "Show our ads on other sites, and measure them." },
]
