import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Badge } from "../../../src/Badge.ts"
import { Button } from "../../../src/Button.ts"
import { Checkbox } from "../../../src/Checkbox.ts"
import { FormField, Input } from "../../../src/FormControls.ts"
import { SegmentedControl } from "../../../src/SegmentedControl.ts"
import { Switch } from "../../../src/Switch.ts"
import { sx } from "../../../src/Sx.ts"
import { color, corner, font, space, tracking } from "../../../src/tokens.stylex.ts"
import { SignInPreview } from "../block-previews/saas/SignIn.ts"
import { RevenueArea } from "../examples/area-chart/demo.ts"
import { TicketsByDay } from "../examples/bar-chart/demo.ts"
import { CustomersByPlan } from "../examples/donut-chart/demo.ts"
import { InvoiceTable } from "../examples/table/demo.ts"
import { CreateWorkspaceForm } from "../examples/form/demo.ts"
import { KpiRow } from "../examples/stat/demo.ts"
import { Outcome } from "../../../src/domain/Outcome.ts"
import { View as RecordView, viewOf } from "../../../src/domain/Record.ts"
import type { Actor } from "../../../src/domain/Actor.ts"
import { Item, Value } from "../../../src/Property.ts"
import { DataGrid } from "../../../src/DataGrid.ts"
import { ConversationView } from "../../../src/Conversation.ts"
import { applyEdit, issueFields, issues, issueShortcuts } from "../examples/_shared/issues.ts"
import { only } from "../../../src/Emit.ts"

// The screens a theme is judged on, each a working component with its sample data. The gallery has
// no theme of its own: the editor sets the token variables on the element around it, so a slider
// moves CSS, never this view.

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr)",
		gap: space.xl,
		minWidth: 0,
	},
	columns: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 760px)": "repeat(2, minmax(0, 1fr))" },
		gap: space.xl,
		alignItems: "start",
	},
	card: {
		display: "grid",
		gap: space.lg,
		minWidth: 0,
		padding: space.xl,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	bare: { display: "grid", gap: space.lg, minWidth: 0 },
	label: { margin: 0, color: color.muted, fontSize: font.xs, fontWeight: 500, letterSpacing: tracking.label, textTransform: "uppercase" },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
	stack: { display: "grid", gap: space.lg },
	grid: { blockSize: 360, inlineSize: "100%" },
	signIn: { display: "grid", minHeight: 0, borderRadius: corner.card, overflow: "hidden", borderWidth: 1, borderStyle: "solid", borderColor: color.line },
})

const GridMessage = UiSchema.TaggedEnum({
	RequestedEditIssue: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedIssueView: { view: RecordView },
})

/** The issue grid, named per gallery so an agent can tell the light copy from the dark one. */
const GalleryGrid = Html.component({
	name: "GalleryGrid",
	props: Schema.Struct({ agentId: Schema.String }),
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome), view: RecordView }),
	message: GridMessage,
}).make({
	init: () => ({ records: issues.slice(0, 8), outcomes: [], view: viewOf({ hidden: ["customer"] }, "table") }),
	update: {
		RequestedEditIssue: ($, { request, item, key, value }) =>
			$.evolve({
				records: (records) => records.map((r) => (r.id === item ? applyEdit(r, key, value) : r)),
				outcomes: (o) => [...o.slice(-10), { _tag: "Accepted", request }],
			}),
		RequestedIssueView: ($, { view }) => $.evolve({ view }),
	},
	view: (h, { records, outcomes, view }) =>
		h.div.attrs(sx(styles.grid)).children(
			DataGrid(h, {
				props: {
					label: "Issues",
					agentId: h.props.agentId,
					records,
					fields: issueFields,
					view,
					title: { label: "Issue", editable: true, width: 260 },
					shortcuts: issueShortcuts,
					resizable: true,
					create: "New issue",
					outcomes,
				},
				onEmit: only({
					RequestedEdit: (edit) => GridMessage.RequestedEditIssue(edit),
					RequestedView: ({ view: next }) => GridMessage.RequestedIssueView({ view: next }),
				}),
			}),
		),
})

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }
const thread = [
	{ id: "m1", actor: ada, at: "2026-12-01T09:41:00Z", body: "Why are sign-in links expiring before the email arrives?" },
	{
		id: "m2",
		actor: scout,
		onBehalfOf: ada,
		at: "2026-12-01T09:42:00Z",
		body: "Links last **10 minutes**, but the mail queue has been taking up to 14. Of the last 200 sends, 31 arrived after their link expired.",
	},
	{ id: "m3", actor: ada, at: "2026-12-01T09:44:00Z", body: "Draft a fix that keeps links valid for 30 minutes." },
]

/** One chart per instance, so the gallery can show several. */
const GalleryChart = Html.component({
	name: "GalleryChart",
	props: Schema.Struct({ chart: Schema.Literals(["revenue", "tickets", "plans"]) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => (h.props.chart === "revenue" ? RevenueArea(h) : h.props.chart === "tickets" ? TicketsByDay(h) : CustomersByPlan(h)),
})

const Message = UiSchema.TaggedEnum({
	ToggledNotify: { checked: Schema.Boolean },
	ToggledDigest: { checked: Schema.Boolean },
	PickedPlan: { plan: Schema.String },
	UpdatedSeats: { value: Schema.String },
})

const Card = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, title: string, children: C, bare = false) =>
	h.section.attrs({ "aria-label": title, ...sx(bare ? styles.bare : styles.card) }).children(h.h3.attrs(sx(styles.label)).children(title), children)

export const ThemeGallery = Html.component({
	name: "ThemeGallery",
	props: Schema.Struct({
		/** names the gallery's regions, so the light and the dark copy read apart */
		scheme: Schema.Literals(["light", "dark"]),
	}),
	model: Schema.Struct({ notify: Schema.Boolean, digest: Schema.Boolean, plan: Schema.String, seats: Schema.String }),
	message: Message,
}).make({
	init: () => ({ notify: true, digest: false, plan: "team", seats: "12" }),
	update: {
		ToggledNotify: ($, { checked }) => $.evolve({ notify: checked }),
		ToggledDigest: ($, { checked }) => $.evolve({ digest: checked }),
		PickedPlan: ($, { plan }) => $.evolve({ plan }),
		UpdatedSeats: ($, { value }) => $.evolve({ seats: value }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.root)).children(
			Card(h, "Dashboard", [
				KpiRow(h),
				GalleryChart(h, { key: "revenue", props: { chart: "revenue" } }),
				h.div.attrs(sx(styles.columns)).children(
					GalleryChart(h, { key: "tickets", props: { chart: "tickets" } }),
					GalleryChart(h, { key: "plans", props: { chart: "plans" } }),
				),
			], true),
			h.div.attrs(sx(styles.columns)).children(
				Card(h, "Controls", h.div.attrs(sx(styles.stack)).children(
					h.div.attrs(sx(styles.row)).children(
						Button(h, { tone: "primary" }).children("Save changes"),
						Button(h, { emphasis: "outline" }).children("Cancel"),
						Button(h, { emphasis: "ghost" }).children("Details"),
						Button(h, { tone: "danger", emphasis: "soft" }).children("Delete"),
					),
					h.div.attrs(sx(styles.row)).children(
						Badge(h, { tone: "success" }).children("Paid"),
						Badge(h, { tone: "info" }).children("In review"),
						Badge(h, { tone: "warning" }).children("Due soon"),
						Badge(h, { tone: "danger" }).children("Overdue"),
						Badge(h).children("Draft"),
					),
					SegmentedControl(h, {
						label: "Plan",
						value: model.plan,
						options: [
							{ value: "starter", label: "Starter" },
							{ value: "team", label: "Team" },
							{ value: "business", label: "Business" },
						],
						onChange: (plan) => Message.PickedPlan({ plan }),
					}),
					FormField(h, { id: h.id("seats"), label: "Seats", description: "Billed monthly per member." }, (attrs) =>
						Input(h).attrs({ ...attrs, type: "number", inputmode: "numeric", min: "1", value: model.seats }).on("input", ({ value }) => Message.UpdatedSeats({ value }))),
					Switch(h, { checked: model.notify, label: "Email me when a run fails", onToggle: (checked) => Message.ToggledNotify({ checked }) }),
					Checkbox(h, { checked: model.digest, label: "Send a weekly digest", onToggle: (checked) => Message.ToggledDigest({ checked }) }),
				)),
				Card(h, "Sign in", h.div.attrs(sx(styles.signIn)).children(SignInPreview(h, {}))),
				Card(h, "Form", CreateWorkspaceForm(h, {})),
				Card(h, "Thread", ConversationView(h, { props: { label: "Sign-in links", agentId: `theme-${h.props.scheme}-thread`, me: ada.id, timeZone: "UTC", messages: thread } })),
			),
			Card(h, "Data grid", GalleryGrid(h, { props: { agentId: `theme-${h.props.scheme}-issues` } })),
			Card(h, "Table", InvoiceTable(h)),
		),
})
