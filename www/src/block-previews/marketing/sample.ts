import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { NavItem } from "../../../../src/blocks/marketing/Nav.ts"
import type { Logo, Stat, Testimonial } from "../../../../src/blocks/marketing/Proof.ts"
import type { Brand } from "../../../../src/blocks/Brand.ts"
import { boltIcon, chartIcon, chatIcon, clockIcon, compassIcon, fileIcon, listIcon, plugIcon, shieldIcon, sparkleIcon } from "../../../../src/blocks/saas/Icons.ts"

// The made-up product the marketing previews sell: Tidewater, where product teams track issues, run
// automations, read their numbers and hand routine work to an agent. Its screens are the app blocks.

export const brand: Brand = { name: "Tidewater", letter: "T", href: "#" }
export const start = { label: "Start free", href: "#signup" }
export const signIn = { label: "Sign in", href: "#signin" }
export const demo = { label: "Book a demo", href: "#demo" }

export const navItems: ReadonlyArray<NavItem> = [
	{
		_tag: "Group",
		value: "product",
		label: "Product",
		links: [
			{ label: "Issues", href: "#issues", icon: listIcon, description: "Triage, assign and ship from one list." },
			{ label: "Automations", href: "#automations", icon: boltIcon, description: "Rules that run when work changes." },
			{ label: "Reports", href: "#reports", icon: chartIcon, description: "Cycle time, load and revenue in one place." },
			{ label: "Agent", href: "#agent", icon: sparkleIcon, description: "Hand off triage and follow-ups." },
			{ label: "Integrations", href: "#integrations", icon: plugIcon, description: "Git, chat, email and webhooks." },
			{ label: "Security", href: "#security", icon: shieldIcon, description: "Single sign-on, audit log, data residency." },
		],
		feature: {
			title: "What shipped in November",
			description: "Saved views for everyone, faster search, and runs you can replay.",
			action: { label: "Read the changelog", href: "#changelog" },
		},
	},
	{
		_tag: "Group",
		value: "resources",
		label: "Resources",
		links: [
			{ label: "Docs", href: "#docs", icon: fileIcon, description: "Set up, import, and use the API." },
			{ label: "Guides", href: "#guides", icon: compassIcon, description: "How teams run their week here." },
			{ label: "Blog", href: "#blog", icon: chatIcon, description: "Notes from the people who build it." },
			{ label: "Status", href: "#status", icon: clockIcon, description: "Uptime and incidents." },
		],
	},
	{ _tag: "Link", label: "Customers", href: "#customers" },
	{ _tag: "Link", label: "Pricing", href: "#pricing" },
]

export const customers: ReadonlyArray<Logo> = [
	{ name: "Larkspur" },
	{ name: "Halden & Co" },
	{ name: "Meridian" },
	{ name: "Fernway" },
	{ name: "Quarry" },
	{ name: "Oakline" },
	{ name: "Saltmarsh" },
	{ name: "Kestrel" },
	{ name: "Juniper" },
	{ name: "Copperfield" },
	{ name: "Brightwater" },
	{ name: "Tamsin" },
]

export const testimonials: ReadonlyArray<Testimonial> = [
	{ quote: "We moved every client project over in a week. Handoffs went from a day to an hour.", name: "Priya Raman", role: "Head of Operations, Larkspur Studio" },
	{ quote: "The automations replaced three scripts nobody wanted to own. When one fails, the run says which step and why.", name: "Tomás Okafor", role: "Engineering Manager, Fernway" },
	{ quote: "Our support leads file bugs straight from the inbox, and engineers see the customer’s words, not a summary of a summary.", name: "Hana Kobayashi", role: "Support Lead, Quarry" },
	{ quote: "I open the dashboard on Monday and know where we stand before standup.", name: "Daniel Weiss", role: "COO, Meridian" },
	{ quote: "The agent does the first pass on new issues: labels, duplicates, an owner. We review its picks instead of starting from zero. It’s right most mornings, and when it isn’t, undo is one click.", name: "Amara Nwosu", role: "Product Lead, Halden & Co" },
	{ quote: "Saved views mean everyone sees their own work first. Nobody asks where things are anymore.", name: "Lena Fischer", role: "Design Director, Oakline" },
]

export const stats: ReadonlyArray<Stat> = [
	{ value: "1,200", label: "Teams", detail: "From 5-person studios to 500-person product orgs." },
	{ value: "38%", label: "Faster cycle time", detail: "Median, in the first quarter after switching." },
	{ value: "2.4M", label: "Automation runs a month", detail: "Each one logged, with its inputs and outputs." },
	{ value: "99.98%", label: "Uptime", detail: "Over the last 12 months, on the public status page." },
]

export const faq = [
	{ question: "How long does it take to move our work over?", answer: "Most teams import in an afternoon. Bring a CSV or connect your current tracker, map the fields, and your history comes with it." },
	{ question: "What counts as a seat?", answer: "Anyone who can sign in. Guests you share a project with are free, and so is the agent." },
	{ question: "Can the agent change things without asking?", answer: "No. It proposes labels, owners and replies, and nothing changes until someone on your team approves. Every change it makes can be undone." },
	{ question: "Where is our data stored?", answer: "In the region you choose when you create the workspace: the United States or the European Union. Backups stay in the same region." },
	{ question: "What happens when the trial ends?", answer: "You choose a plan, or the workspace moves to Free. Nothing is deleted, and you can export everything at any time." },
	{ question: "Do you offer discounts for nonprofits and schools?", answer: "Yes, half off any paid plan. Write to us from your organization’s email." },
]

export const footerColumns = [
	{ title: "Product", links: [{ label: "Issues", href: "#issues" }, { label: "Automations", href: "#automations" }, { label: "Reports", href: "#reports" }, { label: "Agent", href: "#agent" }, { label: "Pricing", href: "#pricing" }] },
	{ title: "Resources", links: [{ label: "Docs", href: "#docs" }, { label: "Guides", href: "#guides" }, { label: "Changelog", href: "#changelog" }, { label: "Status", href: "#status" }] },
	{ title: "Company", links: [{ label: "About", href: "#about" }, { label: "Blog", href: "#blog" }, { label: "Careers", href: "#careers" }, { label: "Contact", href: "#contact" }] },
	{ title: "Trust", links: [{ label: "Security", href: "#security" }, { label: "Data residency", href: "#residency" }, { label: "Subprocessors", href: "#subprocessors" }] },
]

export const legal = [{ label: "Privacy", href: "#privacy" }, { label: "Terms", href: "#terms" }, { label: "Cookies", href: "#cookies" }]

/** A preview with nothing to remember: a view, as a component the catalog can load. */
export const still = (name: string, view: (h: Html.H<never>) => View.Content<never>) =>
	Html.component({ name, model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ({ model }) => model,
		view,
	})

const search = typeof location === "undefined" ? new URLSearchParams() : new URLSearchParams(location.search)
/** `?worst` in the address: long names, big numbers and many items, to check a section holds. */
export const worstCase = search.has("worst")
