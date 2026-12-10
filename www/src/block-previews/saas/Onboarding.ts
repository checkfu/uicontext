import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AuthFrame, AuthHeader } from "../../../../src/blocks/saas/AuthFrame.ts"
import { PathIcon, checkIcon, compassIcon, plusIcon, usersIcon } from "../../../../src/blocks/saas/Icons.ts"
import { TourHint, tourTarget, type TourStep } from "../../../../src/blocks/saas/TourHint.ts"
import { ChecklistStep, WelcomeChecklist } from "../../../../src/blocks/saas/WelcomeChecklist.ts"
import { WorkspaceSetup } from "../../../../src/blocks/saas/WorkspaceSetup.ts"
import { Button } from "../../../../src/Button.ts"
import { formatCount } from "../../../../src/domain/Format.ts"
import { accepted, Outcome, pending, refused } from "../../../../src/domain/Outcome.ts"
import { Input } from "../../../../src/FormControls.ts"
import { Mark } from "../../../../src/Glyph.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, family, tracking } from "../../../../src/tokens.stylex.ts"
import { brand, previewState, Settle, worstCase } from "./sample.ts"

// ---------------------------------------------------------------------------
// Workspace setup: the address "taken" is refused, as a server would

const SetupMessage = UiSchema.TaggedEnum({
	RequestedCreate: { name: Schema.String, slug: Schema.String, invites: Schema.Array(Schema.String) },
	CompletedSettle: { request: Schema.String },
	ClickedStartOver: {},
})

export const WorkspaceSetupPreview = Html.component({
	name: "WorkspaceSetupPreview",
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), name: Schema.String, slug: Schema.String, invited: Schema.Number, run: Schema.Number }),
	message: SetupMessage,
}).make({
	init: () => ({ outcome: null, name: "", slug: "", invited: 0, run: 0 }),
	update: {
		RequestedCreate: ($, { name, slug, invites }) =>
			$.evolve({ outcome: pending("create"), name, slug, invited: invites.length })
				.run(Settle.make({ request: "create", ms: 1000 }).pipe(Command.map((request) => SetupMessage.CompletedSettle({ request })))),
		CompletedSettle: ($, { request }) =>
			$.evolve({ outcome: $.model.slug === "taken" ? refused(request, "The address tidewater.app/taken is taken. Choose another.") : accepted(request) }),
		ClickedStartOver: ($) => $.evolve({ outcome: null, run: (n) => n + 1 }),
	},
	view: (h, model) =>
		model.outcome?._tag === "Accepted"
			? AuthFrame(h, {
					brand,
					children: [
						AuthHeader(h, {
							icon: checkIcon,
							title: `${model.name} is ready`,
							lede: model.invited === 0 ? `Find it at tidewater.app/${model.slug}.` : `Find it at tidewater.app/${model.slug}. We emailed ${formatCount(model.invited, "invitation")}.`,
						}),
						Button(h, { emphasis: "outline", size: "lg" }).on("click", SetupMessage.ClickedStartOver()).children("Start over"),
					],
				})
			: WorkspaceSetup(h, {
					key: String(model.run),
					props: {
						brand,
						host: "tidewater.app/",
						useCases: [
							{ value: "clients", label: "Client work", description: "Projects, approvals and handoffs with clients." },
							{ value: "product", label: "Building a product", description: "Roadmaps, releases and bugs." },
							{ value: "operations", label: "Running operations", description: "Requests, checklists and recurring work." },
							{ value: "other", label: "Something else", description: "Start with an empty workspace." },
						],
						roles: [{ value: "member", label: "Members" }, { value: "admin", label: "Admins" }],
						outcome: model.outcome,
					},
					onEmit: { RequestedCreate: ({ name, slug, invites }) => SetupMessage.RequestedCreate({ name, slug, invites }) },
				}),
})

// ---------------------------------------------------------------------------
// Welcome checklist

const startingSteps: ReadonlyArray<ChecklistStep> = [
	{ id: "profile", title: "Add your photo and title", description: "So teammates know who’s who in comments and assignments.", duration: "1 min", action: { label: "Edit profile" }, done: true },
	{ id: "project", title: "Create your first project", description: "Projects hold tasks, files and decisions for one piece of work. Start from a template or a blank page.", duration: "3 min", action: { label: "Create a project" }, done: true },
	{ id: "import", title: "Bring in your existing work", description: "Import tasks from a spreadsheet or another tool. Columns map to fields, and nothing changes until you confirm.", duration: "5 min", action: { label: "Import" }, done: false },
	{ id: "invite", title: "Invite your team", description: "Work is better together. Invite people by email or share a link that works for a week.", duration: "1 min", action: { label: "Invite people" }, done: false },
	{ id: "notify", title: "Choose your notifications", description: "Pick what reaches your inbox and what waits in the app.", duration: "1 min", action: { label: "Open settings" }, done: false },
]

const ChecklistMessage = UiSchema.TaggedEnum({
	RequestedStep: { id: Schema.String },
	RequestedDone: { id: Schema.String, done: Schema.Boolean },
	RequestedHide: {},
	ClickedShow: {},
})

export const WelcomeChecklistPreview = Html.component({
	name: "WelcomeChecklistPreview",
	model: Schema.Struct({ done: Schema.Array(Schema.String), hidden: Schema.Boolean }),
	message: ChecklistMessage,
}).make({
	init: () => ({
		done: startingSteps.filter((s) => s.done).map((s) => s.id),
		hidden: false,
	}),
	update: {
		// in an app, the step's screen opens; here the step counts as done
		RequestedStep: ($, { id }) => $.evolve({ done: (list) => (list.includes(id) ? list : [...list, id]) }),
		RequestedDone: ($, { id, done }) => $.evolve({ done: (list) => (done ? [...list.filter((d) => d !== id), id] : list.filter((d) => d !== id)) }),
		RequestedHide: ($) => $.evolve({ hidden: true }),
		ClickedShow: ($) => $.evolve({ hidden: false }),
	},
	view: (h, model) =>
		model.hidden
			? AuthFrame(h, { brand, children: [AuthHeader(h, { title: "Checklist hidden", lede: "In your app, people find it again under Help." }), Button(h, { emphasis: "outline" }).on("click", ChecklistMessage.ClickedShow()).children("Show it again")] })
			: WelcomeChecklist(h, {
					props: {
						name: worstCase ? "Maximiliana" : "Ada",
						workspace: worstCase ? "Consolidated Logistics Holdings — North American Freight Operations" : "Larkspur Studio",
						steps: startingSteps.map((s) => ({ ...s, done: previewState("") === "done" || model.done.includes(s.id) })),
						help: [
							{ id: "guide", title: "Read the guide", description: "Ten minutes from blank to your first project.", href: "#guide", icon: "file" },
							{ id: "templates", title: "Browse templates", description: "Client portals, sprint boards and content calendars.", href: "#templates", icon: "folder" },
							{ id: "talk", title: "Talk to us", description: "We answer within a working day.", href: "#support", icon: "chat" },
						],
					},
					onEmit: {
						RequestedStep: ({ id }) => ChecklistMessage.RequestedStep({ id }),
						RequestedDone: ({ id, done }) => ChecklistMessage.RequestedDone({ id, done }),
						RequestedHide: () => ChecklistMessage.RequestedHide(),
					},
				}),
})

// ---------------------------------------------------------------------------
// Tour hint, over a small stand-in for an app

const tour: ReadonlyArray<TourStep> = [
	{ target: "tour-search", title: "Find anything", body: "Search every project, task and comment. Press / from anywhere." },
	{ target: "tour-new", title: "Start a project", body: "Projects hold the tasks, files and decisions for one piece of work." },
	{ target: "tour-share", title: "Bring in your client", body: "Share a project with people outside your team. They see only what you share." },
]

const app = stylex.create({
	frame: { containerType: "inline-size" },
	root: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 640px)": "200px minmax(0, 1fr)" },
		minHeight: 460,
		color: color.fg,
		fontFamily: family.sans,
	},
	side: {
		display: { default: "none", "@container (min-width: 640px)": "flex" },
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderRightWidth: 1,
		borderRightStyle: "solid",
		borderRightColor: color.line,
	},
	brand: { display: "flex", alignItems: "center", gap: space.sm, fontWeight: 600, fontSize: font.sm, paddingBlock: space.xs },
	nav: { display: "grid", gap: 2, marginTop: space.md, fontSize: font.sm, color: color.muted },
	navItem: { paddingBlock: space.xs, paddingInline: space.sm, borderRadius: corner.tag },
	navOn: { backgroundColor: color.selected, color: color.fg },
	main: { display: "grid", alignContent: "start", gap: space.xl, padding: space.xl, minWidth: 0 },
	bar: { display: "flex", gap: space.sm, alignItems: "center", flexWrap: "wrap" },
	search: { flexGrow: 1, minWidth: 140, maxWidth: 360 },
	empty: { display: "grid", justifyItems: "center", gap: space.md, padding: 40, textAlign: "center", borderWidth: 1, borderStyle: "dashed", borderColor: color.lineStrong, borderRadius: corner.card },
	muted: { margin: 0, color: color.muted, fontSize: font.sm },
	h1: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: tracking.display },
})

const TourMessage = UiSchema.TaggedEnum({ RequestedStep: { step: Schema.Number }, RequestedEnd: { finished: Schema.Boolean }, ClickedStart: {} })

export const TourHintPreview = Html.component({
	name: "TourHintPreview",
	model: Schema.Struct({ step: Schema.NullOr(Schema.Number), finished: Schema.Boolean }),
	message: TourMessage,
}).make({
	init: () => ({ step: 0, finished: false }),
	update: {
		RequestedStep: ($, { step }) => $.evolve({ step }),
		RequestedEnd: ($, { finished }) => $.evolve({ step: null, finished }),
		ClickedStart: ($) => $.evolve({ step: 0, finished: false }),
	},
	view: (h, model) => {
		const showing = (id: string) => tourTarget(id, model.step !== null && tour[model.step]?.target === id)
		return h.div.attrs(sx(app.frame)).children(h.div.attrs(sx(app.root)).children(
			h.aside.attrs(sx(app.side)).children(
				h.div.attrs(sx(app.brand)).children(Mark(h, "T", 20), "Tidewater"),
				h.nav.attrs({ "aria-label": "Sections", ...sx(app.nav) }).children(
					h.span.attrs(sx(app.navItem, app.navOn)).children("Home"),
					h.span.attrs(sx(app.navItem)).children("Projects"),
					h.span.attrs(sx(app.navItem)).children("Clients"),
				),
			),
			h.main.attrs(sx(app.main)).children(
				h.div.attrs(sx(app.bar)).children(
					Input(h, { style: [app.search, showing("tour-search")] }).attrs({ id: "tour-search", type: "search", placeholder: "Search", "aria-label": "Search" }),
					Button(h, { tone: "primary", size: "sm", style: showing("tour-new") }).attr("id", "tour-new").children(PathIcon(h, plusIcon, 14), "New project"),
					Button(h, { emphasis: "outline", size: "sm", style: showing("tour-share") }).attr("id", "tour-share").children(PathIcon(h, usersIcon, 14), "Share"),
				),
				h.h1.attrs(sx(app.h1)).children("Home"),
				h.div.attrs(sx(app.empty)).children(
					h.p.attrs(sx(app.muted)).children(model.step === null ? (model.finished ? "That’s the tour. Start your first project when you’re ready." : "Tour skipped.") : "Your projects show up here."),
					model.step === null && Button(h, { emphasis: "outline", size: "sm" }).on("click", TourMessage.ClickedStart()).children(PathIcon(h, compassIcon, 14), "Take the tour"),
				),
			),
			TourHint(h, {
				props: { steps: tour, step: model.step },
				onEmit: {
					RequestedStep: ({ step }) => TourMessage.RequestedStep({ step }),
					RequestedEnd: ({ finished }) => TourMessage.RequestedEnd({ finished }),
				},
			}),
		))
	},
})
