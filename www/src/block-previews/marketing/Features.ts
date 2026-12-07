import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type Feature, FeatureBento, FeatureGrid, FeatureRows, FeatureTabs } from "../../../../src/blocks/marketing/Features.ts"
import { ProductShot } from "../../../../src/blocks/marketing/Section.ts"
import { AgentWorkspacePreview } from "../AgentWorkspace.ts"
import { AutomationRunsPreview } from "../AutomationRuns.ts"
import { DashboardPreview } from "../Dashboard.ts"
import { IssueWorkspacePreview } from "../IssueWorkspace.ts"
import { still } from "./sample.ts"
import { boltIcon, chartIcon, listIcon, searchIcon, shieldIcon, sparkleIcon } from "../../../../src/blocks/saas/Icons.ts"

// The app's real screens, framed: the issue list, automation runs, the dashboard and the agent.
const issues = <M>(h: Html.H<M>, size: "desktop" | "laptop" = "laptop") =>
	ProductShot(h, { label: "The issue list beside an open issue’s details", size, children: IssueWorkspacePreview(h, { key: "issues" }) })
const runs = <M>(h: Html.H<M>, size: "desktop" | "laptop" = "laptop") =>
	ProductShot(h, { label: "Automation runs, with a failed run’s steps open", size, children: AutomationRunsPreview(h, { key: "runs" }) })
const dashboard = <M>(h: Html.H<M>, size: "desktop" | "laptop" = "desktop") =>
	ProductShot(h, { label: "The dashboard: recurring revenue, customers by plan and support tickets", size, children: DashboardPreview(h, { key: "dashboard" }) })
const agent = <M>(h: Html.H<M>, size: "desktop" | "laptop" = "laptop") =>
	ProductShot(h, { label: "The agent proposing a change for review", size, children: AgentWorkspacePreview(h, { key: "agent" }) })

export const features: ReadonlyArray<Feature> = [
	{ icon: listIcon, title: "One list for every issue", body: "Bugs, requests and tasks in one place, with the fields your team actually uses." },
	{ icon: boltIcon, title: "Automations you can read", body: "When a status changes, assign, notify or open a follow-up. Every run is logged step by step." },
	{ icon: chartIcon, title: "Numbers without a spreadsheet", body: "Cycle time, open work by owner and revenue by plan, updated as work moves." },
	{ icon: sparkleIcon, title: "An agent for the first pass", body: "It labels new issues, finds duplicates and suggests an owner. You approve or undo." },
	{ icon: searchIcon, title: "Search that keeps up", body: "Find any issue, comment or run by its words, in under a tenth of a second." },
	{ icon: shieldIcon, title: "Controls for bigger teams", body: "Single sign-on, roles per project and an audit log you can export." },
]

export const FeatureGridPreview = still("FeatureGridPreview", (h) =>
	FeatureGrid(h, {
		eyebrow: "Everything in one workspace",
		title: "Less time on status, more on the work",
		lede: "Tidewater replaces the tracker, the scripts and the weekly spreadsheet with one place your whole team opens.",
		features,
	}))

export const FeatureRowsPreview = still("FeatureRowsPreview", (h) =>
	FeatureRows(h, {
		title: "Built for the way product teams work",
		rows: [
			{
				eyebrow: "Issues",
				title: "Triage a full inbox before standup",
				body: "Search and filter the list, then edit any issue beside it. Your place in the list stays put.",
				points: ["Custom fields and statuses per team", "Keyboard shortcuts for every action", "Saved views for each person"],
				action: { label: "See how triage works", href: "#issues" },
				media: issues(h),
			},
			{
				eyebrow: "Automations",
				title: "Know why a run failed, and run it again",
				body: "Each run lists its steps with their inputs and outputs. Fix the cause, then replay the run from the step that failed.",
				points: ["Triggers on any field change", "Retries with backoff", "Alerts when a rule keeps failing"],
				action: { label: "Browse automation recipes", href: "#automations" },
				media: runs(h),
			},
			{
				eyebrow: "Reports",
				title: "Monday’s numbers, already there",
				body: "Recurring revenue, customers by plan and support load on one screen, scoped by one range control.",
				media: dashboard(h, "laptop"),
			},
		],
	}))

export const FeatureBentoPreview = still("FeatureBentoPreview", (h) =>
	FeatureBento(h, {
		title: "Everything a release needs, in one place",
		lede: "From the first report to the changelog entry, the work stays in one workspace.",
		cells: [
			{ title: "Issues", body: "One list with the fields your team uses, and the details beside it.", media: issues(h) },
			{ icon: boltIcon, title: "Automations", body: "Rules that assign, notify and follow up when work changes." },
			{ icon: sparkleIcon, title: "An agent that asks first", body: "It proposes labels, owners and replies. Nothing changes until you approve." },
			{ title: "Reports", body: "Revenue, customers and tickets by week, without exporting anything.", media: dashboard(h, "laptop") },
			{ title: "Runs", body: "Every automation run, step by step, with a replay button.", media: runs(h) },
		],
	}))

const Message = UiSchema.TaggedEnum({ SelectedTab: { value: Schema.String } })

export const FeatureTabsPreview = Html.component({
	name: "FeatureTabsPreview",
	model: Schema.Struct({ tab: Schema.String }),
	message: Message,
}).make({
	init: () => ({ tab: "issues" }),
	update: { SelectedTab: ($, { value }) => $.evolve({ tab: value }) },
	view: (h, { tab }) =>
		FeatureTabs(h, {
			eyebrow: "A tour",
			title: "See it before you sign up",
			lede: "Issues, automations, reports and the agent, each doing its job on one team’s work.",
			value: tab,
			onChange: (value) => Message.SelectedTab({ value }),
			tabs: [
				{ value: "issues", label: "Issues", icon: listIcon, title: "Triage without losing your place", body: "Filter the list, open an issue beside it, change its status, and move to the next one.", action: { label: "Read the issues guide", href: "#issues" }, media: issues(h) },
				{ value: "automations", label: "Automations", icon: boltIcon, title: "Runs you can read and replay", body: "Every step’s input and output, the error in plain words, and a replay from the failed step.", media: runs(h) },
				{ value: "reports", label: "Reports", icon: chartIcon, title: "The week on one screen", body: "Revenue, customers and support load, scoped by quarter, half or year.", media: dashboard(h, "laptop") },
				{ value: "agent", label: "Agent", icon: sparkleIcon, title: "Hand off the first pass", body: "Ask in plain words. The agent proposes the change and waits for your approval.", media: agent(h) },
			],
		}),
})

