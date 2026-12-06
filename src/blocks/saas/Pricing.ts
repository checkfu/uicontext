import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Badge } from "../../Badge.ts"
import { Button } from "../../Button.ts"
import { SegmentedControl } from "../../SegmentedControl.ts"
import { sx } from "../../Sx.ts"
import { color, corner, elevation, font, motion, space, stroke, typography } from "../../tokens.stylex.ts"
import { type as marketingType } from "../marketing/marketing.stylex.ts"
import { formatMoney } from "./form.ts"
import { Icon } from "./Icons.ts"
import { currencyOf, given, localeOf, localeSource } from "../../Locale.ts"

// A pricing page: a monthly or yearly switch that says what a year saves, the plans side by side
// (one marked as the usual pick), every feature compared in a table, and the questions people ask
// before they pay. The person's current plan says so instead of offering itself. A plan without a
// price ("Talk to us") asks for contact. Choosing a plan is a request: the app opens checkout.
//
// Signed in, it changes the plan: pass `current` and `period`, and each other plan offers a switch.
// `bare` drops the headline and the page's padding, for a dialog that names itself.

export const BillingPeriod = Schema.Literals(["monthly", "yearly"])
export type BillingPeriod = typeof BillingPeriod.Type

export const PricingPlan = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	description: Schema.String,
	/** per seat per month, billed monthly; null for a custom price */
	monthly: Schema.NullOr(Schema.Number),
	/** per seat per month, billed yearly; null for a custom price */
	yearly: Schema.NullOr(Schema.Number),
	/** the lines under the price: "Everything in Starter, plus" first when it builds on another plan */
	features: Schema.Array(Schema.String),
	/** the button's words: "Start free trial", "Talk to us" */
	cta: Schema.String,
	/** a line beside a free price: "for up to 3 people" */
	note: Schema.optional(Schema.String),
	/** the plan most people pick */
	highlight: Schema.optional(Schema.Boolean),
})
export type PricingPlan = typeof PricingPlan.Type

/** A row of the comparison table: a check, a dash, or words per plan id. */
export const ComparisonRow = Schema.Struct({ label: Schema.String, values: Schema.Record(Schema.String, Schema.Union([Schema.Boolean, Schema.String])) })
export const ComparisonGroup = Schema.Struct({ title: Schema.String, rows: Schema.Array(ComparisonRow) })
export const FaqEntry = Schema.Struct({ question: Schema.String, answer: Schema.String })

export const PricingProps = Schema.Struct({
	/** the headline; left out with `bare` */
	title: Schema.optional(Schema.String),
	lede: Schema.optional(Schema.String),
	currency: Schema.String,
	plans: Schema.Array(PricingPlan),
	comparison: Schema.optional(Schema.Array(ComparisonGroup)),
	faq: Schema.optional(Schema.Array(FaqEntry)),
	/** the signed-in workspace's plan, if any: its button says so, and the others offer a switch */
	current: Schema.optional(Schema.String),
	/** the period it opens on: the workspace's own when signed in; yearly by default */
	period: Schema.optional(BillingPeriod),
	/** no headline and no page padding, the plans side by side from 600px: inside a dialog */
	bare: Schema.optional(Schema.Boolean),
	locale: Schema.optional(Schema.String),
	/** 2 when pricing is one section of a longer page: the title is an h2 and the plans' names h3s */
	headingLevel: Schema.optional(Schema.Literals([1, 2])),
	/** @deprecated Use `headingLevel`. */
	level: Schema.optional(Schema.Literals([1, 2])),
})
export type PricingProps = typeof PricingProps.Type

export const PricingMessage = UiSchema.TaggedEnum({ PickedPeriod: { period: Schema.String }, ClickedPlan: { plan: Schema.String } })

export const PricingEvents = UiSchema.TaggedEnum({
	/** the person chose a plan, at the period showing */
	RequestedPlan: { plan: Schema.String, period: BillingPeriod },
})

/** The most a year saves over twelve months, as a whole percent, across plans with both prices. */
export const yearlySaving = (plans: ReadonlyArray<PricingPlan>) => {
	const savings = plans.flatMap((p) => (p.monthly !== null && p.yearly !== null && p.monthly > 0 ? [1 - p.yearly / p.monthly] : []))
	return savings.length === 0 ? 0 : Math.round(Math.max(...savings) * 100)
}

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		boxSizing: "border-box",
		inlineSize: "100%",
		color: color.fg,
		fontFamily: font.sans,
	},
	column: {
		display: "grid",
		gap: { default: 48, "@container (min-width: 720px)": 72 },
		maxWidth: 1120,
		marginInline: "auto",
		paddingInline: { default: space.xl, "@container (min-width: 720px)": 32 },
		paddingBlock: { default: 40, "@container (min-width: 720px)": 64 },
	},
	columnBare: { gap: space.xl, paddingInline: 0, paddingBlock: 0 },
	head: { display: "grid", justifyItems: "center", gap: space.lg, textAlign: "center" },
	// every marketing section's headline: one size, the theme's display face and weight
	title: { margin: 0, fontFamily: typography.displayFamily, fontSize: marketingType.title, lineHeight: 1.12, fontWeight: typography.displayWeight, letterSpacing: marketingType.tight, textWrap: "balance" },
	lede: { margin: 0, maxWidth: "52ch", fontSize: font.lg, lineHeight: 1.5, color: color.muted, textWrap: "pretty" },
	period: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap", justifyContent: "center", marginTop: space.sm },
	periodControl: { width: 220 },
	plans: {
		display: "grid",
		gap: space.lg,
		alignItems: "stretch",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 900px)": "repeat(3, minmax(0, 1fr))" },
		maxWidth: { default: 440, "@container (min-width: 900px)": "none" },
		marginInline: "auto",
		inlineSize: "100%",
	},
	plansBare: {
		// one column per plan, however many
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 600px)": "none" },
		gridAutoColumns: "minmax(0, 1fr)",
		gridAutoFlow: { default: "row", "@container (min-width: 600px)": "column" },
		maxWidth: { default: 440, "@container (min-width: 600px)": "none" },
	},
	planBare: { padding: space.xl, boxShadow: "none" },
	// each card takes four rows of the list's grid, so names, prices, buttons and features line up across cards
	plan: {
		position: "relative",
		display: "grid",
		gridRow: "span 4",
		gridTemplateRows: "subgrid",
		rowGap: space.xl,
		alignContent: "start",
		padding: space.xxl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		minWidth: 0,
	},
	// the usual pick: a ring in the brand's color
	planHighlight: { borderColor: color.brand, boxShadow: `0 0 0 1px ${color.brand}, ${elevation.menu}` },
	planHead: { display: "grid", gap: space.sm },
	planName: { margin: 0, display: "flex", alignItems: "center", gap: space.sm, fontSize: font.lg, fontWeight: 600 },
	planDescription: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: 1.5, minHeight: "3em" },
	price: { display: "flex", alignItems: "baseline", alignSelf: "end", gap: space.sm, flexWrap: "wrap" },
	amount: { fontSize: 40, fontWeight: 650, letterSpacing: "-0.03em", lineHeight: 1, fontVariantNumeric: "tabular-nums" },
	custom: { fontSize: 28, fontWeight: 650, letterSpacing: "-0.02em", lineHeight: 1.2 },
	per: { fontSize: font.sm, color: color.muted, lineHeight: 1.35 },
	was: { fontSize: font.sm, color: color.muted, textDecoration: "line-through", fontVariantNumeric: "tabular-nums" },
	features: { display: "grid", alignContent: "start", gap: space.md, margin: 0, padding: 0, listStyle: "none", fontSize: font.sm, lineHeight: 1.45 },
	feature: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", gap: space.sm, alignItems: "start" },
	check: { color: color.success, marginTop: 1 },
	featureLead: { gridColumnStart: "1", gridColumnEnd: "-1", color: color.muted, fontWeight: 500 },
	cta: { inlineSize: "100%", alignSelf: "start" },
	section: { display: "grid", gap: space.xl },
	sectionTitle: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: "-0.02em", textAlign: "center" },
	tableWrap: {
		overflowX: "auto",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
	},
	table: { inlineSize: "100%", minWidth: 560, borderCollapse: "collapse", fontSize: font.sm },
	th: {
		paddingBlock: space.lg,
		paddingInline: space.lg,
		textAlign: "center",
		fontWeight: 600,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		position: "sticky",
		top: 0,
		backgroundColor: color.panel,
	},
	rowHead: {
		position: "sticky",
		insetInlineStart: 0,
		zIndex: 1,
		backgroundColor: color.panel,
		textAlign: "start",
		fontWeight: 400,
		color: color.fg,
		paddingBlock: space.md,
		paddingInline: space.lg,
		minWidth: 160,
	},
	groupHead: {
		paddingTop: space.xl,
		paddingBottom: space.sm,
		paddingInline: space.lg,
		textAlign: "start",
		fontSize: font.xs,
		fontWeight: 600,
		letterSpacing: "0.04em",
		textTransform: "uppercase",
		color: color.muted,
		position: "sticky",
		insetInlineStart: 0,
	},
	td: { paddingBlock: space.md, paddingInline: space.lg, textAlign: "center", color: color.muted, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	tdHead: { borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	yes: { color: color.fg, display: "inline-flex" },
	faq: { display: "grid", maxWidth: 760, marginInline: "auto", inlineSize: "100%" },
	details: { borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	summary: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.lg,
		paddingBlock: space.lg,
		fontSize: font.base,
		fontWeight: 500,
		cursor: "pointer",
		listStyle: "none",
		"::-webkit-details-marker": { display: "none" },
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	chevron: {
		display: "inline-flex",
		color: color.muted,
		transitionProperty: "transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":is(details[open] *)": "rotate(180deg)" },
	},
	srOnly: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	list: { margin: 0, padding: 0, listStyle: "none" },
	answer: { margin: 0, paddingBottom: space.lg, maxWidth: "65ch", fontSize: font.sm, lineHeight: 1.6, color: color.muted },
})

export const Pricing = Html.component({
	name: "Pricing",
	props: PricingProps,
	model: Schema.Struct({ period: BillingPeriod }),
	message: PricingMessage,
	events: PricingEvents,
	reads: { locale: localeSource },
}).make({
	init: ({ props }) => ({ period: props.period ?? "yearly" }),
	update: {
		PickedPeriod: ($, { period }) => $.evolve({ period: period === "monthly" ? "monthly" : "yearly" }),
		ClickedPlan: ($, { plan }) => $.emit(PricingEvents.RequestedPlan({ plan, period: $.model.period })),
	},
	view: (h, { period }) => {
		const props = h.props
		const saving = yearlySaving(props.plans)
		const money = (n: number) => formatMoney(n, currencyOf(h, props.currency), { whole: true, ...given("locale", localeOf(h, props.locale)) })
		const yearly = period === "yearly"
		const section = (props.headingLevel ?? props.level) === 2
		const top = section ? h.h2 : h.h1
		const sub = section ? h.h3 : h.h2
		const bare = props.bare === true
		const signedIn = props.current !== undefined
		const named = !bare && props.title !== undefined
		return (section && named ? h.section.attrs({ "aria-labelledby": "pricing-title", ...sx(styles.root) }) : h.div.attrs(sx(styles.root))).children(
			h.div.attrs(sx(styles.column, bare && styles.columnBare)).children(
				h.header.attrs(sx(styles.head)).children(
					named && top.attrs({ id: "pricing-title", ...sx(styles.title) }).children(props.title),
					!bare && props.lede !== undefined && h.p.attrs(sx(styles.lede)).children(props.lede),
					h.div.attrs(sx(styles.period)).children(
						SegmentedControl(h, {
							label: "Billing period",
							value: period,
							options: [{ value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }],
							fullWidth: true,
							style: styles.periodControl,
							onChange: (value) => PricingMessage.PickedPeriod({ period: value }),
						}),
						saving > 0 && Badge(h, { tone: "success", pill: true }).children(`Save ${saving}% yearly`),
					),
				),
				h.ul.attrs({ "aria-label": "Plans", ...sx(styles.list, styles.plans, bare && styles.plansBare) }).children(
					props.plans.map((plan) => {
						const price = yearly ? plan.yearly : plan.monthly
						const current = plan.id === props.current
						// the current plan at the other period is a switch of period
						const kept = current && (props.period === undefined || props.period === period)
						const action = kept ? "Current plan"
							: current ? `Switch to ${period}`
							: signedIn && price !== null ? `Switch to ${plan.name}`
							: plan.cta
						return h.li.key(plan.id).attrs({ "aria-labelledby": `plan-${plan.id}`, ...sx(styles.plan, bare && styles.planBare, plan.highlight && styles.planHighlight) }).children(
							h.div.attrs(sx(styles.planHead)).children(
								sub.attrs({ id: `plan-${plan.id}`, ...sx(styles.planName) }).children(
									plan.name,
									plan.highlight === true && !current && Badge(h, { pill: true }).children("Most popular"),
									current && Badge(h, { tone: "success", pill: true }).children("Your plan"),
								),
								h.p.attrs(sx(styles.planDescription)).children(plan.description),
							),
							h.div.attrs(sx(styles.price)).children(
								price === null
									? h.span.attrs(sx(styles.custom)).children("Custom")
									: price === 0
										? h.span.attrs(sx(styles.amount)).children(money(0))
										: [
												yearly && plan.monthly !== null && plan.monthly > price && h.span.attrs({ "aria-label": `was ${money(plan.monthly)}`, ...sx(styles.was) }).children(money(plan.monthly)),
												h.span.attrs(sx(styles.amount)).children(money(price)),
												h.span.attrs(sx(styles.per)).children("per seat / month", h.br, yearly ? `billed yearly (${money(price * 12)})` : "billed monthly"),
											],
								price === 0 && plan.note !== undefined && h.span.attrs(sx(styles.per)).children(plan.note),
							),
							Button(h, { tone: plan.highlight === true ? "primary" : "neutral", size: "lg", style: styles.cta })
								.disabled(kept)
								.on("click", PricingMessage.ClickedPlan({ plan: plan.id }))
								.children(action),
							h.ul.attrs({ "aria-label": `${plan.name} includes`, ...sx(styles.features) }).children(
								plan.features.map((feature, i) =>
									i === 0 && feature.endsWith(", plus")
										? h.li.key(feature).attrs(sx(styles.feature, styles.featureLead)).children(feature)
										: h.li.key(feature).attrs(sx(styles.feature)).children(h.span.attrs(sx(styles.check)).children(Icon(h, "check", 16)), feature),
								),
							),
						)
					}),
				),
				props.comparison !== undefined && props.comparison.length > 0 && h.section.attrs({ "aria-labelledby": "pricing-compare", ...sx(styles.section) }).children(
					sub.attrs({ id: "pricing-compare", ...sx(styles.sectionTitle) }).children("Compare plans"),
					h.div.attrs({ tabindex: "0", role: "region", "aria-label": "Plan comparison, scrolls sideways", ...sx(styles.tableWrap) }).children(
						h.table.attrs(sx(styles.table)).children(
							h.thead.children(
								h.tr.children(
									h.th.attrs({ scope: "col", ...sx(styles.th, styles.rowHead) }).children(h.span.attrs(sx(styles.srOnly)).children("Feature")),
									props.plans.map((plan) => h.th.key(plan.id).attrs({ scope: "col", ...sx(styles.th) }).children(plan.name)),
								),
							),
							props.comparison.map((group) =>
								h.tbody.key(group.title).children(
									h.tr.children(h.th.attrs({ scope: "colgroup", colspan: String(props.plans.length + 1), ...sx(styles.groupHead) }).children(group.title)),
									group.rows.map((row) =>
										h.tr.key(row.label).children(
											h.th.attrs({ scope: "row", ...sx(styles.rowHead, styles.tdHead) }).children(row.label),
											props.plans.map((plan) => {
												const value = row.values[plan.id]
												return h.td.key(plan.id).attrs(sx(styles.td)).children(
													value === true
														? h.span.attrs({ role: "img", "aria-label": "Included", ...sx(styles.yes) }).children(Icon(h, "check", 16))
														: value === false || value === undefined
															? h.span.attrs({ role: "img", "aria-label": "Not included" }).children("—")
															: value,
												)
											}),
										),
									),
								),
							),
						),
					),
				),
				props.faq !== undefined && props.faq.length > 0 && h.section.attrs({ "aria-labelledby": "pricing-faq", ...sx(styles.section) }).children(
					sub.attrs({ id: "pricing-faq", ...sx(styles.sectionTitle) }).children("Questions"),
					h.div.attrs(sx(styles.faq)).children(
						props.faq.map((entry) =>
							h.details.key(entry.question).attrs(sx(styles.details)).children(
								h.summary.attrs(sx(styles.summary)).children(entry.question, h.span.attrs(sx(styles.chevron)).children(Icon(h, "chevronDown", 16))),
								h.p.attrs(sx(styles.answer)).children(entry.answer),
							),
						),
					),
				),
			),
		)
	},
})
