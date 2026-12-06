import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Badge } from "../../Badge.ts"
import { Button } from "../../Button.ts"
import { Dialog, DialogBody } from "../../Dialog.ts"
import { formatCount } from "../../domain/Format.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { FormField, Textarea } from "../../FormControls.ts"
import { SettingsBody, SettingsSection, sectionLevel } from "../../Settings.ts"
import { UsageMeter } from "../../Usage.ts"
import { RadioGroup } from "../../RadioGroup.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, space, stroke, density } from "../../tokens.stylex.ts"
import { FormAlert } from "./AuthFrame.ts"
import { formatMoney, isPending, outcomeOf } from "./form.ts"
import { Icon } from "./Icons.ts"
import { currencyOf, given, localeOf, localeSource } from "../../Locale.ts"

// The billing page: the plan and what it costs, usage against the plan's limits, the card on file,
// and every invoice with its PDF. Cancelling asks why (optional) and says what happens before it
// happens: access to the end of the period, data kept, and how to come back. A plan set to cancel
// says when, and offers to keep it. The app does every change; the page asks and reads props.
// A plan change happens in the app's own dialog (Pricing, signed in); pass its answer as the
// `plan` outcome and the page says it's changing, then that it changed, or why it didn't.

export const BillingPlan = Schema.Struct({
	name: Schema.String,
	/** what the period costs in total */
	amount: Schema.Number,
	period: Schema.Literals(["monthly", "yearly"]),
	seats: Schema.Number,
	/** the next renewal, formatted by the app: "January 14, 2027" */
	renews: Schema.String,
	/** set when the plan ends at the period's end instead of renewing */
	cancelsOn: Schema.optional(Schema.String),
	status: Schema.Literals(["active", "trialing", "past_due"]),
})
export type BillingPlan = typeof BillingPlan.Type

export const BillingUsage = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	used: Schema.Number,
	limit: Schema.NullOr(Schema.Number),
	unit: Schema.String,
	period: Schema.optional(Schema.String),
	resets: Schema.optional(Schema.String),
	atLimit: Schema.optional(Schema.String),
})

export const Invoice = Schema.Struct({
	id: Schema.String,
	/** "INV-2026-0142" */
	number: Schema.String,
	/** formatted by the app: "Dec 14, 2026" */
	date: Schema.String,
	/** "Pro plan, 12 seats, yearly" */
	description: Schema.String,
	amount: Schema.Number,
	status: Schema.Literals(["paid", "due", "failed", "refunded"]),
	/** the PDF */
	href: Schema.String,
})
export type Invoice = typeof Invoice.Type

export const BillingProps = Schema.Struct({
	/** 2 when the block is part of a page with its own `h1`, such as one Settings page holding several */
	headingLevel: Schema.optional(Schema.Literals([1, 2])),
	currency: Schema.String,
	plan: BillingPlan,
	usage: Schema.Array(BillingUsage),
	/** the card on file, or null */
	card: Schema.NullOr(Schema.Struct({ brand: Schema.String, last4: Schema.String, expires: Schema.String })),
	billingEmail: Schema.String,
	invoices: Schema.Array(Invoice),
	/** when the first invoice comes, said while there are none: "December 14" */
	firstInvoice: Schema.optional(Schema.String),
	/** the app's answer: request `cancel`, `resume`, or `plan` for a change made in the app's plan dialog */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	locale: Schema.optional(Schema.String),
})
export type BillingProps = typeof BillingProps.Type

export const cancelReasons = [
	{ value: "price", label: "It costs too much" },
	{ value: "features", label: "It’s missing something we need" },
	{ value: "switching", label: "We’re moving to another tool" },
	{ value: "pause", label: "We’re pausing the project" },
	{ value: "other", label: "Something else" },
] as const

export const BillingModel = Schema.Struct({
	cancelling: Schema.Boolean,
	reason: Schema.NullOr(Schema.String),
	note: Schema.String,
})
export type BillingModel = typeof BillingModel.Type

export const BillingMessage = UiSchema.TaggedEnum({
	ClickedChangePlan: {},
	ClickedCancel: {},
	ClosedCancel: {},
	PickedReason: { reason: Schema.String },
	UpdatedNote: { note: Schema.String },
	ConfirmedCancel: {},
	ClickedResume: {},
	ClickedUpdateCard: {},
	ClickedEditEmail: {},
})

export const BillingEvents = UiSchema.TaggedEnum({
	RequestedChangePlan: {},
	/** end the plan at the period's end; the reason and note are optional feedback */
	RequestedCancel: { reason: Schema.NullOr(Schema.String), note: Schema.String },
	RequestedResume: {},
	RequestedUpdateCard: {},
	RequestedEditEmail: {},
})

const statusBadge = { paid: ["Paid", "success"], due: ["Due", "warning"], failed: ["Failed", "danger"], refunded: ["Refunded", "neutral"] } as const

const styles = stylex.create({
	planCard: { display: "grid", gap: space.xl, paddingBlock: space.xl },
	planTop: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: space.lg, flexWrap: "wrap" },
	planName: { margin: 0, display: "flex", alignItems: "center", gap: space.sm, fontSize: font.xl, fontWeight: 600, letterSpacing: "-0.02em" },
	planPrice: { margin: 0, marginTop: space.xs, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	planActions: { display: "flex", gap: space.sm, flexWrap: "wrap" },
	facts: {
		display: "grid",
		gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
		gap: space.lg,
		margin: 0,
		paddingTop: space.lg,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	fact: { display: "grid", gap: 2, minWidth: 0 },
	factLabel: { fontSize: font.sm, color: color.muted },
	factValue: { margin: 0, fontSize: font.base, fontWeight: 500, fontVariantNumeric: "tabular-nums" },
	meters: { display: "grid", gap: space.xl, paddingBlock: space.xl },
	cardRow: { display: "flex", alignItems: "center", gap: space.lg, paddingBlock: space.lg, flexWrap: "wrap" },
	cardIcon: { display: "grid", placeItems: "center", width: 44, height: 30, borderRadius: `calc(${corner.control} - 2px)`, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.raised, color: color.muted, flexShrink: 0 },
	cardText: { display: "grid", gap: 2, flexGrow: 1, minWidth: 0 },
	cardMain: { fontWeight: 500, overflowWrap: "anywhere" },
	cardSub: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	divider: { height: 1, backgroundColor: color.line, marginInline: `calc(-1 * ${space.xl})` },
	table: { inlineSize: "100%", borderCollapse: "collapse", fontSize: font.sm },
	th: { textAlign: "start", fontWeight: 500, color: color.muted, paddingBlock: space.md, paddingInline: { default: space.sm, "@container (min-width: 480px)": space.lg }, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, whiteSpace: "nowrap" },
	td: { paddingBlock: space.md, paddingInline: { default: space.sm, "@container (min-width: 480px)": space.lg }, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, verticalAlign: "middle" },
	lastRow: { borderBottomWidth: 0 },
	num: { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	wideOnly: { display: { default: "none", "@container (min-width: 640px)": "table-cell" } },
	// on a phone the download keeps its icon and drops the word
	pdfWord: { display: { default: "none", "@container (min-width: 480px)": "inline" } },
	invoiceNumber: { fontFamily: font.mono, fontSize: font.xs, color: color.muted },
	invoiceDate: { whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	description: { color: color.muted, maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	download: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		color: color.fg,
		textDecoration: "none",
		borderRadius: corner.tag,
		paddingBlock: space.xs,
		paddingInline: space.sm,
		minHeight: { default: null, "@media (pointer: coarse)": density.control },
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	empty: { display: "grid", justifyItems: "center", gap: space.sm, paddingBlock: 40, paddingInline: space.xl, textAlign: "center" },
	emptyIcon: { color: color.muted },
	emptyTitle: { margin: 0, fontWeight: 500 },
	emptyHint: { margin: 0, fontSize: font.sm, color: color.muted },
	consequences: { display: "grid", gap: space.sm, margin: 0, paddingInlineStart: 18, fontSize: font.sm, lineHeight: 1.5, color: color.muted },
	srOnly: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	dialogBody: { display: "grid", gap: space.xl },
})

export const Billing = Html.component({
	name: "Billing",
	props: BillingProps,
	model: BillingModel,
	message: BillingMessage,
	events: BillingEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, cancelling: false }),
}).make({
	init: () => ({ cancelling: false, reason: null, note: "" }),
	update: {
		ClickedChangePlan: ($) => (isPending(outcomeOf($.props.outcome, "plan")) ? $.model : $.emit(BillingEvents.RequestedChangePlan())),
		ClickedCancel: ($) => $.evolve({ cancelling: true }),
		ClosedCancel: ($) => $.evolve({ cancelling: false }),
		PickedReason: ($, { reason }) => $.evolve({ reason }),
		UpdatedNote: ($, { note }) => $.evolve({ note }),
		ConfirmedCancel: ($) =>
			isPending($.props.outcome) ? $.model : $.evolve({ cancelling: false }).emit(BillingEvents.RequestedCancel({ reason: $.model.reason, note: $.model.note.trim() })),
		ClickedResume: ($) => (isPending($.props.outcome) ? $.model : $.emit(BillingEvents.RequestedResume())),
		ClickedUpdateCard: ($) => $.emit(BillingEvents.RequestedUpdateCard()),
		ClickedEditEmail: ($) => $.emit(BillingEvents.RequestedEditEmail()),
	},
	view: (h, model) => {
		const props = h.props
		const { plan } = props
		const money = (n: number) => formatMoney(n, currencyOf(h, props.currency), given("locale", localeOf(h, props.locale)))
		const cancel = outcomeOf(props.outcome, "cancel")
		const resume = outcomeOf(props.outcome, "resume")
		const change = outcomeOf(props.outcome, "plan")
		const refused = [cancel, resume, change].find((o) => o?._tag === "Refused")
		const changed = change?._tag === "Accepted"
		const ending = plan.cancelsOn !== undefined
		const fact = (label: string, value: string) =>
			h.div.attrs(sx(styles.fact)).children(h.dt.attrs(sx(styles.factLabel)).children(label), h.dd.attrs(sx(styles.factValue)).children(value))
		return h.div.children(
			SettingsBody(h, {
				headingLevel: props.headingLevel ?? 1,
				title: "Billing",
				lead: "Your plan, usage, payment method and invoices.",
				children: [
					refused?._tag === "Refused" && FormAlert(h, { tone: "danger", text: refused.reason }),
					changed && FormAlert(h, { tone: "success", text: `You’re on ${plan.name}, billed ${plan.period === "yearly" ? "yearly" : "monthly"}.` }),
					plan.status === "past_due" && FormAlert(h, { tone: "danger", text: "Your last payment failed. Update your card to keep your plan." }),
					SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: "Plan",
						card: "plain",
						children: [h.div.attrs(sx(styles.planCard)).children(
							h.div.attrs(sx(styles.planTop)).children(
								h.div.children(
									h.p.attrs(sx(styles.planName)).children(
										plan.name,
										plan.status === "trialing" && Badge(h, { tone: "info", pill: true }).children("Trial"),
										ending && Badge(h, { tone: "warning", pill: true }).children("Ending"),
									),
									h.p.attrs(sx(styles.planPrice)).children(`${money(plan.amount)} per ${plan.period === "yearly" ? "year" : "month"} · ${formatCount(plan.seats, "seat")}`),
								),
								h.div.attrs(sx(styles.planActions)).children(
									ending
										? Button(h, { tone: "primary" })
												.attr("aria-disabled", isPending(resume) ? "true" : undefined)
												.on("click", BillingMessage.ClickedResume())
												.children(isPending(resume) ? "Keeping…" : "Keep my plan")
										: [
												Button(h)
													.attr("aria-disabled", isPending(change) ? "true" : undefined)
													.on("click", BillingMessage.ClickedChangePlan())
													.children(isPending(change) ? "Changing…" : "Change plan"),
												Button(h, { emphasis: "ghost", tone: "danger" })
													.attr("aria-disabled", isPending(cancel) ? "true" : undefined)
													.on("click", BillingMessage.ClickedCancel())
													.children(isPending(cancel) ? "Cancelling…" : "Cancel plan"),
											],
								),
							),
							h.dl.attrs(sx(styles.facts)).children(
								ending ? fact("Ends on", plan.cancelsOn ?? "") : fact(plan.status === "trialing" ? "Trial ends" : "Renews on", plan.renews),
								fact("Billing period", plan.period === "yearly" ? "Yearly" : "Monthly"),
								fact("Seats", formatCount(plan.seats, "seat")),
							),
						)],
					}),
					props.usage.length > 0 && SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: "Usage",
						description: "What this workspace used against its plan.",
						children: [h.div.attrs(sx(styles.meters)).children(
							props.usage.map((u) =>
								h.div.key(u.id).children(
									UsageMeter(h, {
										label: u.label,
										used: u.used,
										limit: u.limit,
										unit: u.unit,
										...(u.period === undefined ? {} : { period: u.period }),
										...(u.resets === undefined ? {} : { resets: u.resets }),
										...(u.atLimit === undefined ? {} : { atLimit: u.atLimit }),
									}),
								),
							),
						)],
					}),
					SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: "Payment method",
						children: [
							h.div.attrs(sx(styles.cardRow)).children(
								h.span.attrs(sx(styles.cardIcon)).children(Icon(h, "card", 18)),
								h.div.attrs(sx(styles.cardText)).children(
									props.card === null
										? [h.span.attrs(sx(styles.cardMain)).children("No card on file"), h.span.attrs(sx(styles.cardSub)).children("Add one before your trial ends to keep your plan.")]
										: [h.span.attrs(sx(styles.cardMain)).children(`${props.card.brand} ending in ${props.card.last4}`), h.span.attrs(sx(styles.cardSub)).children(`Expires ${props.card.expires}`)],
								),
								Button(h, { size: "sm" }).on("click", BillingMessage.ClickedUpdateCard()).children(props.card === null ? "Add card" : "Update"),
							),
							h.div.attrs(sx(styles.divider)),
							h.div.attrs(sx(styles.cardRow)).children(
								h.span.attrs(sx(styles.cardIcon)).children(Icon(h, "mail", 18)),
								h.div.attrs(sx(styles.cardText)).children(
									h.span.attrs(sx(styles.cardMain)).children(props.billingEmail),
									h.span.attrs(sx(styles.cardSub)).children("Invoices and receipts go here."),
								),
								Button(h, { size: "sm" }).on("click", BillingMessage.ClickedEditEmail()).children("Edit"),
							),
						],
					}),
					SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: "Invoices",
						card: "flush",
						children:
							[props.invoices.length === 0
								? h.div.attrs(sx(styles.empty)).children(
										h.span.attrs(sx(styles.emptyIcon)).children(Icon(h, "receipt", 24)),
										h.p.attrs(sx(styles.emptyTitle)).children("No invoices yet"),
										h.p.attrs(sx(styles.emptyHint)).children(props.firstInvoice === undefined ? "Invoices show here after each payment." : `Your first invoice arrives on ${props.firstInvoice}.`),
									)
								: h.table.attrs(sx(styles.table)).children(
										h.thead.children(
											h.tr.children(
												h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Date"),
												h.th.attrs({ scope: "col", ...sx(styles.th, styles.wideOnly) }).children("Description"),
												h.th.attrs({ scope: "col", ...sx(styles.th, styles.num) }).children("Amount"),
												h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Status"),
												h.th.attrs({ scope: "col", ...sx(styles.th, styles.num) }).children(h.span.attrs(sx(styles.srOnly)).children("Download")),
											),
										),
										h.tbody.children(
											props.invoices.map((invoice, i) => {
												const last = i === props.invoices.length - 1
												const [label, tone] = statusBadge[invoice.status]
												const td = (...extra: ReadonlyArray<stylex.StyleXStyles | false>) => sx(styles.td, last && styles.lastRow, ...extra)
												return h.tr.key(invoice.id).children(
													h.td.attrs(td(styles.invoiceDate)).children(invoice.date, h.br, h.span.attrs(sx(styles.invoiceNumber)).children(invoice.number)),
													h.td.attrs({ title: invoice.description, ...td(styles.wideOnly, styles.description) }).children(invoice.description),
													h.td.attrs(td(styles.num)).children(money(invoice.amount)),
													h.td.attrs(td()).children(Badge(h, { tone, dot: true }).children(label)),
													h.td.attrs(td(styles.num)).children(
														h.a.attrs({ href: invoice.href, download: "", "aria-label": `PDF of invoice ${invoice.number}`, ...sx(styles.download) }).children(Icon(h, "download", 14), h.span.attrs(sx(styles.pdfWord)).children("PDF")),
													),
												)
											}),
										),
									)],
					}),
				],
			}),
			Dialog(h, {
				open: model.cancelling,
				title: `Cancel ${plan.name}?`,
				description: `Your plan ends on ${plan.renews}. Nothing changes before then.`,
				onOpenChange: () => BillingMessage.ClosedCancel(),
				children: [
					DialogBody(h, [h.div.attrs(sx(styles.dialogBody)).children(
						h.ul.attrs(sx(styles.consequences)).children(
							h.li.children(`Everyone keeps access until ${plan.renews}.`),
							h.li.children("After that, the workspace becomes read-only. Nothing is deleted for 90 days."),
							h.li.children("Restart any time from this page, and pick up where you left off."),
						),
						FormField(h, { id: "cancel-reason", label: "Why are you cancelling? (optional)", group: true }, (field) =>
							RadioGroup(h, { id: "cancel-reason-option", value: model.reason, options: cancelReasons, onChange: (reason) => BillingMessage.PickedReason({ reason }), field }),
						),
						model.reason !== null && FormField(h, { id: "cancel-note", label: model.reason === "features" ? "What’s missing?" : "Anything else? (optional)" }, (attrs) =>
							Textarea(h).attrs({ ...attrs, rows: "3", maxlength: "1000" }).value(model.note).on("input", ({ value }) => BillingMessage.UpdatedNote({ note: value })),
						),
					)]),
				],
				footer: [
					Button(h).on("click", BillingMessage.ClosedCancel()).children("Keep my plan"),
					Button(h, { tone: "danger" }).on("click", BillingMessage.ConfirmedCancel()).children(`Cancel on ${plan.renews}`),
				],
			}),
		)
	},
})
