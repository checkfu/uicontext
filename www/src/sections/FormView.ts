import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { CopyButton } from "../../../src/CopyButton.ts"
import { Outcome } from "../../../src/domain/Outcome.ts"
import { type FormConfig, type Item, type Property, Value } from "../../../src/domain/Record.ts"
import { Input } from "../../../src/FormControls.ts"
import { FormView } from "../../../src/kit/FormView.ts"
import { SegmentedControl } from "../../../src/SegmentedControl.ts"
import { sx } from "../../../src/Sx.ts"
import { Switch } from "../../../src/Switch.ts"
import { color, font, radius, space } from "../../../src/tokens.stylex.ts"
import { Section } from "../Section.ts"

// Form View: the public "Request a demo" form over a CRM's Leads collection. It asks every kind a
// person can fill, with required fields, help text and a hidden "Source: Web form". The pretend
// server takes a moment, then refuses addresses at freemail.test and accepts the rest. The owner's
// share link sits in the `share` slot.

const fields: ReadonlyArray<Property> = [
	{ key: "contact", label: "Your name", kind: "text" },
	{ key: "email", label: "Work email", kind: "email" },
	{ key: "phone", label: "Phone", kind: "phone" },
	{ key: "website", label: "Company website", kind: "url" },
	{
		key: "size",
		label: "Team size",
		kind: "select",
		options: [
			{ value: "1-10", label: "1–10" },
			{ value: "11-50", label: "11–50" },
			{ value: "51-200", label: "51–200" },
			{ value: "201-1000", label: "201–1,000" },
			{ value: "1000+", label: "1,000+" },
		],
	},
	{
		key: "industry",
		label: "Industry",
		kind: "select",
		options: [
			{ value: "software", label: "Software" },
			{ value: "finance", label: "Financial services" },
			{ value: "health", label: "Healthcare" },
			{ value: "retail", label: "Retail and e-commerce" },
			{ value: "manufacturing", label: "Manufacturing" },
			{ value: "education", label: "Education" },
			{ value: "public", label: "Public sector" },
			{ value: "other", label: "Something else" },
		],
	},
	{
		key: "interests",
		label: "Interested in",
		kind: "multiSelect",
		options: [
			{ value: "grid", label: "Data grid" },
			{ value: "automations", label: "Automations" },
			{ value: "agents", label: "Agents" },
			{ value: "forms", label: "Forms" },
			{ value: "api", label: "API and webhooks" },
			{ value: "sso", label: "SSO and audit" },
		],
	},
	{ key: "budget", label: "Annual budget", kind: "number", format: { style: "currency", currency: "USD" } },
	{ key: "start", label: "Ideal start date", kind: "date" },
	{ key: "urgency", label: "How urgent is this?", kind: "rating", max: 5 },
	{
		key: "rep",
		label: "Have you spoken with someone on our team?",
		kind: "person",
		options: [
			{ value: "ana", label: "Ana Lopez" },
			{ value: "ben", label: "Ben Okafor" },
			{ value: "cy", label: "Cy Park" },
			{ value: "dee", label: "Dee Ruiz" },
		],
	},
	{
		key: "partners",
		label: "Partners you work with",
		kind: "relation",
		relation: { target: "Partners", multiple: true },
		options: [
			{ value: "p1", label: "Northwind Consulting" },
			{ value: "p2", label: "Brightline Systems" },
			{ value: "p3", label: "Harbor & Pine Analytics" },
			{ value: "p4", label: "Quarry Digital" },
			{ value: "p5", label: "Tallgrass Integrations" },
			{ value: "p6", label: "Bluebird Data Co." },
			{ value: "p7", label: "Granite Peak Partners" },
		],
	},
	{ key: "docs", label: "Requirements or RFP", kind: "attachment" },
	{ key: "details", label: "What are you hoping to solve?", kind: "text" },
	{ key: "consent", label: "I agree to be contacted about this request", kind: "checkbox" },
	{
		key: "source",
		label: "Source",
		kind: "select",
		options: [
			{ value: "web", label: "Web form" },
			{ value: "event", label: "Event" },
			{ value: "referral", label: "Referral" },
		],
	},
	{ key: "score", label: "Lead score", kind: "formula", formula: 'prop("Annual budget") / 1000', result: "number" },
]

const form: FormConfig = {
	title: "Request a demo",
	description:
		"Tell us a little about your team and we'll set up a 30-minute walkthrough tailored to how you work. We reply within one business day.",
	fields: [
		{ key: "contact", required: true },
		{ key: "email", required: true, help: "We'll send the invite here." },
		{ key: "title", label: "Company", required: true },
		{ key: "website" },
		{ key: "phone", help: "Only if you'd like a call instead of email." },
		{ key: "size", required: true },
		{ key: "industry" },
		{ key: "interests", label: "What would you like to see?", help: "Pick as many as you like." },
		{ key: "budget", help: "A rough figure is fine. It helps us bring the right people." },
		{ key: "start" },
		{ key: "urgency", required: true },
		{ key: "rep" },
		{ key: "partners", help: "If a partner manages your tools, we'll include them." },
		{ key: "docs", help: "Links to a requirements doc or an RFP, one at a time." },
		{ key: "details", help: "A few sentences about your workflow and what's slowing it down." },
		{ key: "consent", required: true },
		{ key: "source", hidden: true },
		{ key: "score" },
	],
	defaults: { source: "web" },
	submitLabel: "Request demo",
	success: "Thanks! Your request is in. Someone from our team will email you within one business day to pick a time.",
}

const records: ReadonlyArray<Item> = [
	{ id: "l1", title: "Lumen Freight", values: { contact: "Priya Shah", email: "priya@lumenfreight.test", source: "web" } },
	{ id: "l2", title: "Okapi Health", values: { contact: "Marco Diaz", email: "marco@okapihealth.test", source: "event" } },
]

const SHARE_URL = "https://forms.acme.test/f/request-a-demo"
const REFUSED_DOMAIN = "freemail.test"

const Message = UiSchema.TaggedEnum({
	RequestedSubmitForm: { request: Schema.String, values: Schema.Record(Schema.String, Value) },
	CompletedAnswerForm: { request: Schema.String, refused: Schema.NullOr(Schema.String) },
	PickedPreviewState: { value: Schema.String },
	ToggledOwnerView: { checked: Schema.Boolean },
})

const AnswerForm = Command.make(
	"FormViewGallery.AnswerForm",
	{ args: { request: Schema.String, refused: Schema.NullOr(Schema.String) } },
	(args) => Effect.sleep("900 millis").pipe(Effect.as(Message.CompletedAnswerForm(args))),
)

const styles = stylex.create({
	stage: {
		display: "grid",
		gap: space.xl,
		paddingBlock: { default: 32, "@media (max-width: 600px)": 16 },
		paddingInline: { default: space.xl, "@media (max-width: 600px)": 0 },
		borderRadius: radius.xl,
		backgroundColor: color.app,
		backgroundImage: `radial-gradient(circle at 1px 1px, color-mix(in srgb, ${color.fg} 7%, transparent) 1px, transparent 0)`,
		backgroundSize: "20px 20px",
	},
	toolbar: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xl,
	},
	share: {
		display: "grid",
		gap: space.sm,
		paddingBlock: space.lg,
		paddingInline: space.xl,
		borderWidth: 1,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
		borderRadius: radius.lg,
		backgroundColor: color.panel,
	},
	shareHead: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	shareTitle: { margin: 0, fontSize: font.sm, fontWeight: 600 },
	shareNote: { margin: 0, color: color.faint, fontSize: font.xs },
	shareRow: { display: "flex", alignItems: "center", gap: space.sm },
	url: { flexGrow: 1, minInlineSize: 0, fontFamily: font.mono, fontSize: font.sm, color: color.muted },
})

export const FormViewSection = Html.component({
	name: "FormViewSection",
	model: Schema.Struct({
		preview: Schema.Literals(["live", "closed", "submitted"]),
		owner: Schema.Boolean,
		outcome: Schema.NullOr(Outcome),

		responses: Schema.Number,
	}),
	message: Message,
}).make({
	init: () => ({ preview: "live", owner: true, outcome: null, responses: records.length }),
	update: {
		RequestedSubmitForm: ($, { request, values }) => {
			const email = typeof values.email === "string" ? values.email.toLowerCase() : ""
			const refused = email.endsWith(`@${REFUSED_DOMAIN}`)
				? `Use your work email. Addresses at ${REFUSED_DOMAIN} can't book a demo.`
				: null
			return $.evolve({ outcome: { _tag: "Pending", request } }).run(AnswerForm.make({ request, refused }))
		},
		CompletedAnswerForm: ($, { request, refused }) =>
			$.model.outcome?.request !== request
				? $.model
				: refused === null
					? $.evolve({ outcome: { _tag: "Accepted", request }, responses: $.model.responses + 1 })
					: $.evolve({ outcome: { _tag: "Refused", request, reason: refused } }),
		PickedPreviewState: ($, { value }) => {
			const preview = value === "closed" || value === "submitted" ? value : "live"
			if (preview === $.model.preview) return $.model
			return $.evolve({
				preview,

				outcome: preview === "submitted" ? { _tag: "Accepted", request: "preview" } : null,
			})
		},
		ToggledOwnerView: ($, { checked }) => $.evolve({ owner: checked }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Form View",
			children: [
				h.div.attrs(sx(styles.stage)).children(
					h.div.attrs(sx(styles.toolbar)).children(
						SegmentedControl(h, {
							key: "state",
							label: "Preview",
							size: "sm",
							value: model.preview,
							options: [
								{ value: "live", label: "Open" },
								{ value: "submitted", label: "Submitted" },
								{ value: "closed", label: "Closed" },
							],
							onPick: (value) => Message.PickedPreviewState({ value }),
						}),
						Switch(h, {
							size: "sm",
							label: "Owner view",
							checked: model.owner,
							onToggle: (checked) => Message.ToggledOwnerView({ checked }),
						}),
					),
					FormView(h, {
						key: `form-${model.preview}`,
						props: {
							agentId: model.preview === "live" ? "gallery-form-view" : `gallery-form-view-${model.preview}`,
							label: "Request a demo",
							records: Array.from({ length: model.responses }, (_, i) => records[i % records.length]!),
							fields,
							view: {
								layout: "form",
								form:
									model.preview === "closed"
										? { ...form, closed: "We're not taking demo requests this week while the team is at our user conference. Check back on Monday, December 8." }
										: form,
							},
							outcome: model.outcome,
						},
						slots: {
							share: model.owner &&
								h.div.attrs(sx(styles.share)).children(
									h.div.attrs(sx(styles.shareHead)).children(
										h.p.attrs(sx(styles.shareTitle)).children("Share this form"),
										h.p.attrs(sx(styles.shareNote)).children(`Only you see this · ${model.responses} responses so far`),
									),
									h.div.attrs(sx(styles.shareRow)).children(
										Input(h, { style: styles.url }).attrs({
											type: "text",
											readonly: "",
											value: SHARE_URL,
											"aria-label": "Form link",
										}),
										CopyButton(h, { props: { value: SHARE_URL, label: "Copy link", accessibleName: "Copy form link" } }),
									),
								),
						},
						onEmit: {
							RequestedSubmit: ({ request, values }) => Message.RequestedSubmitForm({ request, values }),
							RequestedEdit: () => undefined,
							RequestedOpen: () => undefined,
							RequestedCreate: () => undefined,
							RequestedAction: () => undefined,
							RequestedReorder: () => undefined,
							RequestedView: () => undefined,
							Selected: () => undefined,
						},
					}),
				),
			],
		}),
})
