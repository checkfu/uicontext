import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { EmailCapture } from "../../../../src/blocks/marketing/EmailCapture.ts"
import { FooterLarge, FooterSimple } from "../../../../src/blocks/marketing/Footer.ts"
import { LogoCloud, Stats, Testimonials } from "../../../../src/blocks/marketing/Proof.ts"
import { Comparison, CtaBanner, Faq, Integrations, Newsletter, Team } from "../../../../src/blocks/marketing/Sections.ts"
import { accepted, Outcome, pending } from "../../../../src/domain/Outcome.ts"
import { Settle } from "../saas/sample.ts"
import { brand, customers, demo, faq, footerColumns, legal, start, stats, still, testimonials, worstCase } from "./sample.ts"
import { branchIcon, calendarIcon, chatIcon, codeIcon, fileIcon, mailIcon, shieldIcon, webhookIcon } from "../../../../src/blocks/saas/Icons.ts"

export const TestimonialGridPreview = still("TestimonialGridPreview", (h) =>
	Testimonials(h, {
		title: "Teams that switched, in their words",
		lede: "From studios of five to product groups of five hundred.",
		featured: testimonials[0]!,
		testimonials: worstCase
			? [...testimonials.slice(1), { quote: "Yes.", name: "Bo", role: "CTO" }, { quote: testimonials[4]!.quote, name: "Maximiliane Oyelaran-Featherstonehaugh", role: "Vice President of Customer Operations, Consolidated Logistics Holdings" }]
			: testimonials.slice(1),
	}))

export const LogoCloudPreview = still("LogoCloudPreview", (h) =>
	LogoCloud(h, { title: "1,200 teams plan and ship here", lede: "Studios, startups and product groups at companies you know.", logos: customers }))

export const StatsPreview = still("StatsPreview", (h) =>
	Stats(h, {
		eyebrow: "By the numbers",
		title: "What changes in the first quarter",
		lede: "Measured across teams that moved their work to Tidewater in 2025 and 2026.",
		stats: worstCase ? [...stats.slice(0, 3), { value: "12,840,000,000", label: "Events processed", detail: "Every field change, comment and run step since launch." }] : stats,
	}))

const FaqMessage = UiSchema.TaggedEnum({ ToggledFaq: { open: Schema.Array(Schema.String) } })

export const FaqPreview = Html.component({ name: "FaqPreview", model: Schema.Struct({ open: Schema.Array(Schema.String) }), message: FaqMessage }).make({
	init: () => ({ open: [faq[0]!.question] }),
	update: { ToggledFaq: ($, { open }) => $.evolve({ open }) },
	view: (h, { open }) =>
		Faq(h, {
			title: "Questions before you start",
			lede: "The short answers. The docs have the long ones.",
			items: faq,
			open,
			onOpenChange: (open) => FaqMessage.ToggledFaq({ open }),
			contact: { label: "Ask us anything else", href: "#contact" },
		}),
})

export const CtaBannerPreview = still("CtaBannerPreview", (h) =>
	CtaBanner(h, {
		brand: true,
		title: "Move your team over this week",
		lede: "Import from a spreadsheet or another tracker. We’ll help with the first project.",
		primary: start,
		secondary: demo,
	}))

const NewsMessage = UiSchema.TaggedEnum({ RequestedSubscribe: { request: Schema.String }, Settled: { request: Schema.String } })

export const NewsletterPreview = Html.component({ name: "NewsletterPreview", model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }), message: NewsMessage }).make({
	init: () => ({ outcome: null }),
	update: {
		RequestedSubscribe: ($, { request }) => $.evolve({ outcome: pending(request) }).run(Settle.make({ request, ms: 800 }).pipe(Command.map((request) => NewsMessage.Settled({ request })))),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request) }),
	},
	view: (h, { outcome }) =>
		Newsletter(h, {
			muted: true,
			title: "What shipped, once a month",
			lede: "The changelog’s highlights and one longer note from the team. No other mail.",
			form: EmailCapture(h, {
				props: { id: "newsletter-email", label: "Email", button: "Subscribe", note: "Unsubscribe from any email in one click.", done: "Subscribed. The next one goes to {email} on the first Tuesday of the month.", outcome },
				onEmit: { RequestedSubscribe: ({ request }) => NewsMessage.RequestedSubscribe({ request }) },
			}),
		}),
})

export const ComparisonPreview = still("ComparisonPreview", (h) =>
	Comparison(h, {
		title: "Tidewater, or what you use now",
		lede: "How it compares with a shared spreadsheet and a general-purpose tracker.",
		columns: [
			{ id: "us", label: "Tidewater", ours: true },
			{ id: "sheet", label: "Spreadsheet" },
			{ id: "tracker", label: "General tracker" },
		],
		groups: [
			{ title: "Work", rows: [
				{ label: "Custom fields and statuses", values: { us: true, sheet: true, tracker: true } },
				{ label: "Edit beside the list", values: { us: true, sheet: false, tracker: false } },
				{ label: "Saved views per person", values: { us: true, sheet: false, tracker: true } },
				{ label: "Keyboard shortcuts", values: { us: "Every action", sheet: "Some", tracker: "Some" } },
			] },
			{ title: "Automation", rows: [
				{ label: "Rules on any field change", values: { us: true, sheet: false, tracker: true } },
				{ label: "Replay a failed run", values: { us: true, sheet: false, tracker: false } },
				{ label: "Agent for the first pass", values: { us: "Asks before it acts", sheet: false, tracker: false } },
			] },
			{ title: "Control", rows: [
				{ label: "Single sign-on", values: { us: "Business plan", sheet: "Depends", tracker: "Enterprise plan" } },
				{ label: "Audit log", values: { us: true, sheet: false, tracker: true } },
			] },
		],
	}))

export const IntegrationsPreview = still("IntegrationsPreview", (h) =>
	Integrations(h, {
		eyebrow: "Integrations",
		title: "Works with what you already use",
		lede: "Connect once, and issues, runs and messages flow both ways.",
		items: [
			{ name: "Git", icon: branchIcon, description: "Link branches and pull requests. Issues close when the change merges.", href: "#git" },
			{ name: "Team chat", icon: chatIcon, description: "Post updates to a channel, and file issues from a message.", href: "#chat" },
			{ name: "Email", icon: mailIcon, description: "Forward a customer’s email and it becomes an issue with the thread.", href: "#email" },
			{ name: "Calendar", icon: calendarIcon, description: "Due dates and cycles on your calendar, kept in step.", href: "#calendar" },
			{ name: "Webhooks", icon: webhookIcon, description: "Send any change to your own service, signed and retried.", href: "#webhooks" },
			{ name: "REST API", icon: codeIcon, description: "Read and write everything you see, with typed clients.", href: "#api" },
			{ name: "Single sign-on", icon: shieldIcon, description: "SAML and SCIM for your identity provider.", href: "#sso" },
			{ name: "Spreadsheet import", icon: fileIcon, description: "Bring a CSV, map its columns, and keep your history.", href: "#import", tag: "Beta" },
		],
		request: { label: "Ask for an integration", href: "#request" },
	}))

const people = [
	{ name: "Ines Carvalho", role: "Co-founder, CEO", bio: "Ran product at a logistics startup for six years." },
	{ name: "Kwame Mensah", role: "Co-founder, CTO", bio: "Built search and sync engines; still writes the parser." },
	{ name: "Yuki Tanaka", role: "Head of Design" },
	{ name: "Rafael Ortiz", role: "Engineering, Automations" },
	{ name: "Sofia Lindqvist", role: "Engineering, Search" },
	{ name: "Arjun Mehta", role: "Customer Success" },
	{ name: "Chloé Martin", role: "Engineering, Agent" },
	{ name: "Omar Haddad", role: "Security and Compliance" },
]

export const TeamPreview = still("TeamPreview", (h) =>
	Team(h, {
		title: "The people who build Tidewater",
		lede: "Twenty-four of us in six time zones, most of us former product managers and engineers who wanted a calmer tracker.",
		people: worstCase ? [...people, { name: "Bartholomew Featherstonehaugh-Oyelaran", role: "Principal Engineer, Platform Reliability and Developer Experience" }] : people,
		hiring: { label: "See open roles", href: "#jobs" },
	}))

export const FooterSimplePreview = still("FooterSimplePreview", (h) =>
	FooterSimple(h, {
		brand,
		links: [{ label: "Pricing", href: "#pricing" }, { label: "Docs", href: "#docs" }, { label: "Changelog", href: "#changelog" }, { label: "Status", href: "#status" }, { label: "Privacy", href: "#privacy" }, { label: "Terms", href: "#terms" }],
		fine: "© 2026 Tidewater, Inc.",
	}))

const FooterMessage = UiSchema.TaggedEnum({ RequestedSubscribe: { request: Schema.String }, Settled: { request: Schema.String } })

export const FooterLargePreview = Html.component({ name: "FooterLargePreview", model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }), message: FooterMessage }).make({
	init: () => ({ outcome: null }),
	update: {
		RequestedSubscribe: ($, { request }) => $.evolve({ outcome: pending(request) }).run(Settle.make({ request, ms: 800 }).pipe(Command.map((request) => FooterMessage.Settled({ request })))),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request) }),
	},
	view: (h, { outcome }) =>
		FooterLarge(h, {
			brand,
			blurb: "Issues, automations and reports for product teams. Made in Lisbon and Accra.",
			columns: footerColumns,
			legal,
			fine: "© 2026 Tidewater, Inc.",
			form: EmailCapture(h, {
				props: { id: "footer-email", label: "Email for the monthly changelog", button: "Subscribe", note: "The changelog, once a month.", done: "Subscribed as {email}.", outcome },
				onEmit: { RequestedSubscribe: ({ request }) => FooterMessage.RequestedSubscribe({ request }) },
			}),
		}),
})
