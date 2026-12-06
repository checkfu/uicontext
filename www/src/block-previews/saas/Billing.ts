import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Redacted, Schema } from "effect"
import { AuthFrame, AuthHeader } from "../../../../src/blocks/saas/AuthFrame.ts"
import { Billing, type Invoice } from "../../../../src/blocks/saas/Billing.ts"
import { Checkout } from "../../../../src/blocks/saas/Checkout.ts"
import { Pricing, type PricingPlan } from "../../../../src/blocks/saas/Pricing.ts"
import { Faq } from "../../../../src/blocks/marketing/Sections.ts"
import { Button } from "../../../../src/Button.ts"
import { accepted, Outcome, pending, refused } from "../../../../src/domain/Outcome.ts"
import { brand, previewState, Settle, worstCase } from "./sample.ts"
import { only } from "../../../../src/Emit.ts"

const settle = <A>(request: string, map: (request: string) => A, ms = 900) => Settle.make({ request, ms }).pipe(Command.map(map))

// ---------------------------------------------------------------------------
// Pricing

export const plans: ReadonlyArray<PricingPlan> = [
	{ id: "free", name: "Free", description: "For trying it out with a small team.", monthly: 0, yearly: 0, note: "for up to 3 people", cta: "Start for free", features: ["3 projects", "Unlimited tasks", "1 GB of files", "Email support"] },
	{ id: "pro", name: "Pro", description: "For teams that run client and product work here every day.", monthly: 15, yearly: 12, cta: "Start 14-day trial", highlight: true, features: ["Everything in Free, plus", "Unlimited projects", "Client sharing", "Automations, 5,000 runs a month", "100 GB of files"] },
	{ id: "business", name: "Business", description: "For organizations that need control, audit and single sign-on.", monthly: null, yearly: null, cta: "Talk to us", features: ["Everything in Pro, plus", "Single sign-on and SCIM", "Audit log", "Unlimited automation runs", "A named contact"] },
]

const PricingMessage = UiSchema.TaggedEnum({ RequestedPlan: { plan: Schema.String, period: Schema.String }, ClickedBack: {} })

export const PricingPreview = Html.component({
	name: "PricingPreview",
	model: Schema.Struct({ chose: Schema.NullOr(Schema.String) }),
	message: PricingMessage,
}).make({
	init: () => ({ chose: null }),
	update: {
		RequestedPlan: ($, { plan, period }) => $.evolve({ chose: `${plans.find((p) => p.id === plan)?.name ?? plan}, billed ${period}` }),
		ClickedBack: ($) => $.evolve({ chose: null }),
	},
	view: (h, { chose }) =>
		chose !== null
			? AuthFrame(h, { brand, children: [AuthHeader(h, { title: "Next: checkout", lede: `You picked ${chose}. Your app opens checkout here.` }), Button(h, { emphasis: "outline" }).on("click", PricingMessage.ClickedBack()).children("Back to pricing")] })
			: h.div.children(
					Pricing(h, {
					props: {
						title: "Plans that grow with your team",
						lede: "Start free. Upgrade when you need more projects, automations or control.",
						currency: "USD",
						plans,
						...(previewState("") === "pro" ? { current: "pro" } : {}),
						comparison: [
							{ title: "Work", rows: [
								{ label: "Projects", values: { free: "3", pro: "Unlimited", business: "Unlimited" } },
								{ label: "File storage", values: { free: "1 GB", pro: "100 GB", business: "1 TB" } },
								{ label: "Client sharing", values: { free: false, pro: true, business: true } },
								{ label: "Automation runs", values: { free: "100 / month", pro: "5,000 / month", business: "Unlimited" } },
							] },
							{ title: "Security", rows: [
								{ label: "Two-step verification", values: { free: true, pro: true, business: true } },
								{ label: "Single sign-on", values: { free: false, pro: false, business: true } },
								{ label: "Audit log", values: { free: false, pro: false, business: "1 year" } },
							] },
							{ title: "Support", rows: [
								{ label: "Email support", values: { free: true, pro: true, business: true } },
								{ label: "Response time", values: { free: "3 days", pro: "1 day", business: "4 hours" } },
							] },
						],
					},
					onEmit: { RequestedPlan: ({ plan, period }) => PricingMessage.RequestedPlan({ plan, period }) },
				}),
					// the questions people ask before they pay: the page's Faq section, keeping its own open state
					Faq(h, {
						title: "Questions",
						items: [
							{ question: "What counts as a seat?", answer: "Anyone who can sign in to your workspace. Clients you share a project with are free." },
							{ question: "Can I change plans later?", answer: "Yes. Upgrades start at once and you pay the difference for the rest of the period. Downgrades start at the next renewal." },
							{ question: "What happens when the trial ends?", answer: "You choose a plan, or the workspace moves to Free. Nothing is deleted." },
							{ question: "Do you offer discounts for nonprofits and schools?", answer: "Yes, half off any paid plan. Write to us from your organization’s email." },
						],
					}),
				),
})

// ---------------------------------------------------------------------------
// Checkout: SAVE20 takes 20% off; a card number ending in 0002 is declined, as a test card would be

const CheckoutMessage = UiSchema.TaggedEnum({
	RequestedPeriod: { period: Schema.Literals(["monthly", "yearly"]) },
	RequestedPromo: { code: Schema.String },
	RequestedRemovePromo: {},
	RequestedPay: { declined: Schema.Boolean },
	CompletedSettle: { request: Schema.String },
	ClickedBack: {},
})

export const CheckoutPreview = Html.component({
	name: "CheckoutPreview",
	model: Schema.Struct({
		period: Schema.Literals(["monthly", "yearly"]),
		outcome: Schema.NullOr(Outcome),
		code: Schema.String,
		promo: Schema.NullOr(Schema.String),
		declined: Schema.Boolean,
	}),
	message: CheckoutMessage,
}).make({
	init: () => ({ period: "yearly" as const, outcome: null, code: "", promo: null, declined: false }),
	update: {
		RequestedPeriod: ($, { period }) => $.evolve({ period }),
		RequestedPromo: ($, { code }) => $.evolve({ outcome: pending("promo"), code }).run(settle("promo", (request) => CheckoutMessage.CompletedSettle({ request }), 600)),
		RequestedRemovePromo: ($) => $.evolve({ promo: null, outcome: null }),
		RequestedPay: ($, { declined }) => $.evolve({ outcome: pending("pay"), declined }).run(settle("pay", (request) => CheckoutMessage.CompletedSettle({ request }), 1200)),
		CompletedSettle: ($, { request }) =>
			request === "promo"
				? $.model.code === "SAVE20"
					? $.evolve({ outcome: accepted(request), promo: "SAVE20" })
					: $.evolve({ outcome: refused(request, `“${$.model.code}” isn’t a valid code, or it expired.`) })
				: $.evolve({ outcome: $.model.declined ? refused(request, "Your card was declined. Try another card, or ask your bank why.") : accepted(request) }),
		ClickedBack: ($) => $.evolve({ outcome: null }),
	},
	view: (h, model) =>
		model.outcome?._tag === "Accepted" && model.outcome.request === "pay"
			? AuthFrame(h, { brand, children: [AuthHeader(h, { title: "Your provider confirms the charge", lede: "In your app, the payment provider’s answer lands here: a receipt, or a step to verify the card." }), Button(h, { emphasis: "outline" }).on("click", CheckoutMessage.ClickedBack()).children("Back to checkout")] })
			: Checkout(h, {
					// the seats are a seed: a server render can't see `?worst`, so the client mounts its own
					key: worstCase ? "worst" : "sample",
					props: {
						plan: { id: "pro", name: "Pro", monthly: 15, yearly: 12 },
						period: model.period,
						currency: "USD",
						// the workspace's eleven people, on the twelve seats the billing page shows
						initialSeats: worstCase ? 1284 : 12,
						minSeats: worstCase ? 1200 : 11,
						maxSeats: 5000,
						tax: { label: "Sales tax", rate: 0.0875 },
						promo: model.promo === null ? null : { code: model.promo, percentOff: 20, label: "20% off the first year" },
						payment: previewState("fields") === "element" ? { _tag: "element", mountId: "payment-element" } : { _tag: "fields" },
						email: "billing@larkspur.studio",
						countries: [{ value: "US", label: "United States" }, { value: "CA", label: "Canada" }, { value: "GB", label: "United Kingdom" }, { value: "DE", label: "Germany" }, { value: "JP", label: "Japan" }],
						thisMonth: "2026-12",
						outcome: model.outcome,
					},
					onEmit: {
						RequestedPeriod: ({ period }) => CheckoutMessage.RequestedPeriod({ period }),
						RequestedPromo: ({ code }) => CheckoutMessage.RequestedPromo({ code }),
						RequestedRemovePromo: () => CheckoutMessage.RequestedRemovePromo(),
						RequestedPay: ({ card }) => CheckoutMessage.RequestedPay({ declined: card === undefined ? false : declinedCard(card.number) }),
					},
				}),
})

const declinedCard = (number: Redacted.Redacted<string>) => Redacted.value(number).endsWith("0002")

// ---------------------------------------------------------------------------
// Billing page

const invoices = (count: number): ReadonlyArray<Invoice> =>
	Array.from({ length: count }, (_, i) => {
		const month = ["Dec", "Nov", "Oct", "Sep", "Aug", "Jul", "Jun", "May", "Apr", "Mar", "Feb", "Jan"][i % 12]!
		const year = 2026 - Math.floor(i / 12)
		return {
			id: `inv-${i}`,
			number: `INV-${year}-${String(142 - i).padStart(4, "0")}`,
			date: `${month} 14, ${year}`,
			description: i === 0 ? "Pro plan, 12 seats, monthly — includes 2 seats added Nov 30 (prorated)" : "Pro plan, 12 seats, monthly",
			amount: i === 0 ? 211.5 : 180,
			status: i === 0 ? "due" : i === 3 ? "refunded" : "paid",
			href: "#invoice.pdf",
		}
	})

const BillingMessage = UiSchema.TaggedEnum({
	RequestedCancel: {},
	RequestedResume: {},
	CompletedSettle: { request: Schema.String },
})

export const BillingPreview = Html.component({
	name: "BillingPreview",
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), cancelled: Schema.Boolean }),
	message: BillingMessage,
}).make({
	init: () => ({ outcome: null, cancelled: false }),
	update: {
		RequestedCancel: ($) => $.evolve({ outcome: pending("cancel") }).run(settle("cancel", (request) => BillingMessage.CompletedSettle({ request }))),
		RequestedResume: ($) => $.evolve({ outcome: pending("resume") }).run(settle("resume", (request) => BillingMessage.CompletedSettle({ request }))),
		CompletedSettle: ($, { request }) => $.evolve({ outcome: accepted(request), cancelled: request === "cancel" }),
	},
	view: (h, model) => {
		const state = previewState("")
		const count = state === "none" ? 0 : state === "one" ? 1 : worstCase ? 36 : 6
		return Billing(h, {
			props: {
				currency: "USD",
				plan: { name: "Pro", amount: 180, period: "monthly", seats: 12, renews: "January 14, 2027", status: state === "past-due" ? "past_due" : "active", ...(model.cancelled ? { cancelsOn: "January 14, 2027" } : {}) },
				usage: [
					{ id: "seats", label: "Seats", used: 11, limit: 12, unit: "seats", atLimit: "Inviting past 12 people adds a seat to your next invoice." },
					{ id: "runs", label: "Automation runs", used: 4_312, limit: 5_000, unit: "runs", period: "this month", resets: "Resets Jan 1" },
					{ id: "storage", label: "File storage", used: 38, limit: 100, unit: "GB" },
				],
				card: state === "no-card" ? null : { brand: "Business debit card", last4: "4242", expires: "08/2028" },
				billingEmail: worstCase ? "accounts-payable.north-america@consolidated-logistics-holdings.example" : "billing@larkspur.studio",
				invoices: invoices(count),
				firstInvoice: "December 14",
				outcome: model.outcome,
			},
			onEmit: only({
				RequestedCancel: () => BillingMessage.RequestedCancel(),
				RequestedResume: () => BillingMessage.RequestedResume(),
			}),
		})
	},
})
