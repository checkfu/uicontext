import { Command, Component } from "effect/ui"
import { Effect, Schema } from "effect"
import type { Outcome } from "../../domain/Outcome.ts"
import { buildingIcon, globeIcon, keyIcon, passkeyIcon } from "./Icons.ts"

// The checks the app screens' forms share. Each returns the sentence to show under the field, or
// undefined when the value is fine. They run as the person types once a submit was tried, so a
// field never scolds before anyone asked it to be right.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

export const isEmail = (value: string) => EMAIL.test(value.trim())

export const emailProblem = (value: string): string | undefined =>
	value.trim() === "" ? "Enter your email." : isEmail(value) ? undefined : "Enter an email like name@company.com."

export const requiredProblem = (value: string, sentence: string): string | undefined =>
	value.trim() === "" ? sentence : undefined

/** "$1,234.50", or "$12" when `whole` and the amount has no cents. Amounts are in major units. */
export const formatMoney = (amount: number, currency: string, options: { readonly whole?: boolean; readonly locale?: string } = {}) => {
	const cents = !(options.whole === true && Number.isInteger(amount))
	return new Intl.NumberFormat(options.locale, { style: "currency", currency, minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 }).format(amount)
}

/** A FormField's `error`, only when there is one (the field takes no `undefined`). */
export const errorOf = (problem: string | undefined): { readonly error?: string } => (problem === undefined ? {} : { error: problem })

/** The app's answer to one of the screen's requests, or null. */
export const outcomeOf = (outcome: Outcome | null | undefined, request: string) =>
	outcome?.request === request ? outcome : null

/** A request of this screen's is in flight. */
export const isPending = (outcome: Outcome | null | undefined, request?: string) =>
	outcome?._tag === "Pending" && (request === undefined || outcome.request === request)

/** Why the app refused a request, or null. */
export const refusal = (outcome: Outcome | null | undefined, request?: string) =>
	outcome?._tag === "Refused" && (request === undefined || outcome.request === request) ? outcome.reason : null

/** A sign-in method beyond email: a passkey, the company's single sign-on, or a provider of the app's. */
export const AuthProvider = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the button's words: "Continue with a passkey" */
	label: Schema.String,
	icon: Schema.Literals(["passkey", "building", "key", "globe"]),
})
export type AuthProvider = typeof AuthProvider.Type
/** Each provider's icon, so a sign-in screen ships these four and not the whole set. */
export const providerIcons = { passkey: passkeyIcon, building: buildingIcon, key: keyIcon, globe: globeIcon } as const

/** Waits one second: the beat of a resend countdown. Map it to the screen's `Ticked`. */
export const WaitOneSecond = /* @__PURE__ */ Command.make("saas/WaitOneSecond", { args: { left: Schema.Number }, mode: "switch" }, ({ left }) =>
	Effect.sleep("1 second").pipe(Effect.as(left - 1)),
)

/** "0:42", for a countdown in seconds. */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, "0")}`

/**
 * Moves focus to the element with this id: for a control drawn by a kit component (a Checkbox),
 * which takes no ref. Elsewhere prefer `HtmlCommand.focus` with a ref.
 */
export const FocusById = /* @__PURE__ */ Command.make("saas/FocusById", { args: { id: Schema.String } }, ({ id }) =>
	Effect.sync(() => {
		if (typeof document === "undefined") return
		const element = document.getElementById(id)
		// a group (radios) takes focus on its tab stop, not on its frame
		const target = element?.matches("button, input, select, textarea, [tabindex]") === true
			? element
			: element?.querySelector<HTMLElement>('[tabindex="0"], input:not([type=hidden]), button')
		target?.focus()
	}).pipe(Effect.as(Component.noop)),
)
