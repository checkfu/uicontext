import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { LandingPage } from "../../../../src/blocks/marketing/LandingPage.ts"
import { ProductShot } from "../../../../src/blocks/marketing/Section.ts"
import { Pricing } from "../../../../src/blocks/saas/Pricing.ts"
import { AgentWorkspacePreview } from "../AgentWorkspace.ts"
import { AutomationRunsPreview } from "../AutomationRuns.ts"
import { DashboardPreview } from "../Dashboard.ts"
import { IssueWorkspacePreview } from "../IssueWorkspace.ts"
import { plans } from "../saas/Billing.ts"
import { features } from "./Features.ts"
import { brand, customers, demo, faq, footerColumns, legal, signIn, start, stats, testimonials } from "./sample.ts"
import { boltIcon, chartIcon, listIcon, sparkleIcon } from "../../../../src/blocks/saas/Icons.ts"

// Tidewater's whole landing page, from the sections, with its real screens.

const Message = UiSchema.TaggedEnum({
	SelectedTab: { value: Schema.String },
	RequestedPlan: { plan: Schema.String },
})

export const LandingPagePreview = Html.component({
	name: "LandingPagePreview",
	model: Schema.Struct({ tab: Schema.String }),
	message: Message,
}).make({
	init: () => ({ tab: "issues" }),
	update: {
		SelectedTab: ($, { value }) => $.evolve({ tab: value }),
		RequestedPlan: ($) => $.model,
	},
	view: (h, model) =>
		LandingPage(h, {
			nav: {
				brand,
				items: [
					{ _tag: "Link", label: "Tour", href: "#tour" },
					{ _tag: "Link", label: "Features", href: "#features" },
					{ _tag: "Link", label: "Customers", href: "#customers" },
					{ _tag: "Link", label: "Pricing", href: "#pricing" },
					{ _tag: "Link", label: "Questions", href: "#faq" },
				],
				signIn,
				primary: start,
			},
			hero: {
				layout: "split",
				eyebrow: "For product teams of 5 to 500",
				title: "Track every issue from report to release",
				lede: "Tidewater keeps your team’s issues, automations and numbers in one workspace, so the next thing to do is always on screen.",
				primary: start,
				secondary: demo,
				note: "Free for up to 3 people. No card needed.",
				media: ProductShot(h, { label: "The issue list beside an open issue’s details", size: "laptop", children: IssueWorkspacePreview(h, { key: "hero" }) }),
				logos: { label: "Used every day by 1,200 teams, including", logos: customers.slice(0, 6) },
			},
			tour: {
				eyebrow: "A tour",
				title: "See it with your team’s work",
				value: model.tab,
				onChange: (value) => Message.SelectedTab({ value }),
				tabs: [
					{ value: "issues", label: "Issues", icon: listIcon, title: "Triage without losing your place", body: "Filter the list, open an issue beside it, change its status, and move to the next one.", media: ProductShot(h, { label: "The issue list beside an open issue’s details", size: "laptop", children: IssueWorkspacePreview(h, { key: "tour-issues" }) }) },
					{ value: "automations", label: "Automations", icon: boltIcon, title: "Runs you can read and replay", body: "Every step’s input and output, the error in plain words, and a replay from the failed step.", media: ProductShot(h, { label: "Automation runs, with a failed run’s steps open", size: "laptop", children: AutomationRunsPreview(h, { key: "tour-runs" }) }) },
					{ value: "reports", label: "Reports", icon: chartIcon, title: "The week on one screen", body: "Revenue, customers and support load, scoped by quarter, half or year.", media: ProductShot(h, { label: "The dashboard", size: "laptop", children: DashboardPreview(h, { key: "tour-dashboard" }) }) },
					{ value: "agent", label: "Agent", icon: sparkleIcon, title: "Hand off the first pass", body: "Ask in plain words. The agent proposes the change and waits for your approval.", media: ProductShot(h, { label: "The agent proposing a change for review", size: "laptop", children: AgentWorkspacePreview(h, { key: "tour-agent" }) }) },
				],
			},
			features: { title: "Less time on status, more on the work", lede: "One place for the tracker, the scripts and the weekly spreadsheet.", features },
			stats: { title: "What changes in the first quarter", lede: "Measured across teams that moved their work to Tidewater in 2025 and 2026.", stats },
			testimonials: { title: "Teams that switched, in their words", testimonials: testimonials.slice(0, 3) },
			pricing: Pricing(h, {
				props: { headingLevel: 2, title: "Pricing that grows with your team", lede: "Start free. Pay per person when you need more.", currency: "USD", plans },
				onEmit: { RequestedPlan: ({ plan }) => Message.RequestedPlan({ plan }) },
			}),
			faq: { title: "Questions before you start", items: faq, contact: { label: "Ask us anything else", href: "#contact" }, muted: true },
			cta: { brand: true, title: "Move your team over this week", lede: "Import from a spreadsheet or another tracker. We’ll help with the first project.", primary: start, secondary: demo },
			footer: { brand, blurb: "Issues, automations and reports for product teams. Made in Lisbon and Accra.", columns: footerColumns, legal, fine: "© 2026 Tidewater, Inc." },
		}),
})
