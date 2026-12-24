import { type View, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import * as stylex from "@stylexjs/stylex"
import { Accordion } from "../../Accordion.ts"
import { Avatar } from "../../Avatar.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, leading, motion, space, stroke, tracking, weight } from "../../tokens.stylex.ts"
import { PathIcon, arrowRightIcon, checkIcon, plusIcon, type IconPaths } from "../saas/Icons.ts"
import { type Action, ActionLink, ArrowLink, Section, SectionHeader, sectionStyles } from "./Section.ts"

// The sections between the features and the footer:
//
// - `Faq`: the questions people ask before they buy, one answer open at a time. The caller keeps
//   which are open, as with any Accordion; the browser's find in page opens a closed answer.
// - `CtaBanner`: the last push, on the brand’s band or on the panel.
// - `Newsletter`: a line on what arrives and how often, beside an EmailCapture.
// - `Comparison`: the product against the other ways to do the job, one column marked as yours.
// - `Integrations`: what it connects to, each a link to its setup page, and a way to ask for more.
// - `Team`: the people, with a link to open roles.

interface Header {
	readonly id?: string
	readonly eyebrow?: string
	readonly title: string
	readonly lede?: string
	readonly muted?: boolean
}

const optional = <K extends string, V>(key: K, value: V | undefined): { readonly [P in K]?: V } =>
	(value === undefined ? {} : { [key]: value }) as { readonly [P in K]?: V }

const headerOf = <M>(h: Html.H<M>, id: string, options: Header, center = false, actions?: View.Content<M>) =>
	SectionHeader(h, {
		id,
		title: options.title,
		...(center ? { align: "center" as const } : {}),
		...optional("eyebrow", options.eyebrow),
		...optional("lede", options.lede),
		...(actions === undefined ? {} : { actions }),
	})

const styles = stylex.create({
	faq: {
		display: "grid",
		gap: { default: space.xxl, "@container (min-width: 1024px)": 64 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 4fr) minmax(0, 7fr)" },
		alignItems: "start",
	},
	faqHeader: { position: { default: "static", "@container (min-width: 1024px)": "sticky" }, insetBlockStart: space.xxl },
	faqAnswer: { margin: 0, maxInlineSize: "65ch", fontSize: font.base, lineHeight: leading.prose, color: color.muted, textWrap: "pretty" },
	faqItems: { fontSize: font.lg },
	cta: {
		display: "grid",
		gap: space.xxl,
		alignItems: "center",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 1fr) auto" },
		padding: { default: space.xxl, "@container (min-width: 560px) and (max-width: 1023.98px)": 40, "@container (min-width: 1024px)": 56 },
		borderRadius: { default: `calc(${corner.card} + 4px)`, "@container (min-width: 768px)": `calc(${corner.card} + 12px)` },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.app,
	},
	// the brand band: the brand's color in light; in dark, a raised surface tinted by it, so the page's
	// last push never turns into the brightest thing on a dark screen
	ctaBrand: {
		backgroundColor: `light-dark(${color.brand}, color-mix(in srgb, ${color.brand} 14%, ${color.raised}))`,
		color: `light-dark(${color.brandFg}, ${color.fg})`,
		borderColor: `light-dark(transparent, color-mix(in srgb, ${color.brand} 28%, ${color.line}))`,
	},
	ctaCopy: { display: "grid", gap: space.lg },
	ctaTitle: { color: "inherit" },
	ctaLede: { margin: 0, maxInlineSize: "44ch", fontSize: font.lg, lineHeight: leading.body, color: color.muted },
	ctaLedeBrand: { color: `light-dark(color-mix(in srgb, ${color.brandFg} 84%, ${color.brand}), ${color.muted})` },
	ctaActions: { display: "flex", flexWrap: "wrap", gap: space.lg },
	// on the band the main button is paper in light and the brand in dark, so it still reads as main
	brandPrimary: {
		backgroundColor: {
			default: `light-dark(${color.brandFg}, ${color.brand})`,
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `light-dark(color-mix(in srgb, ${color.brandFg} 90%, ${color.brand}), color-mix(in srgb, ${color.brand} 88%, ${color.fg}))` },
		},
		color: `light-dark(${color.brand}, ${color.brandFg})`,
		borderColor: "transparent",
	},
	brandSecondary: {
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "color-mix(in srgb, currentColor 12%, transparent)" } },
		color: "inherit",
		borderColor: "color-mix(in srgb, currentColor 36%, transparent)",
		outlineColor: "currentColor",
	},
	newsletter: {
		display: "grid",
		gap: space.xxl,
		alignItems: "center",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 1fr) minmax(0, 1fr)" },
	},
	tableWrap: {
		overflowX: "auto",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	table: { inlineSize: "100%", minInlineSize: 520, borderCollapse: "collapse", fontSize: font.base },
	th: {
		paddingBlock: space.xl,
		paddingInline: space.lg,
		textAlign: "center",
		fontWeight: weight.semibold,
		verticalAlign: "bottom",
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
	},
	rowHead: {
		position: "sticky",
		insetInlineStart: 0,
		zIndex: 1,
		backgroundColor: color.panel,
		textAlign: "start",
		fontWeight: `calc(${weight.regular} + 50)`,
		paddingBlock: space.lg,
		paddingInline: space.xl,
		minInlineSize: { default: 128, "@container (min-width: 768px)": 200 },
		maxInlineSize: { default: 160, "@container (min-width: 768px)": "none" },
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	td: {
		paddingBlock: space.lg,
		paddingInline: space.lg,
		textAlign: "center",
		color: color.muted,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	ours: { backgroundColor: `color-mix(in srgb, ${color.fg} 4%, ${color.panel})`, color: color.fg },
	yes: { display: "inline-flex", color: color.success },
	no: { color: color.faint },
	group: {
		paddingBlockStart: space.xl,
		paddingBlockEnd: space.sm,
		paddingInline: space.xl,
		textAlign: "start",
		fontSize: font.xs,
		fontWeight: weight.semibold,
		letterSpacing: tracking.caps,
		textTransform: "uppercase",
		color: color.muted,
		position: "sticky",
		insetInlineStart: 0,
	},
	cards: {
		display: "grid",
		gap: space.lg,
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 560px) and (max-width: 1023.98px)": "repeat(2, minmax(0, 1fr))", "@container (min-width: 1024px)": "repeat(4, minmax(0, 1fr))" },
	},
	card: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr)",
		alignContent: "start",
		columnGap: space.lg,
		rowGap: space.xs,
		blockSize: "100%",
		boxSizing: "border-box",
		padding: space.xl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		borderRadius: corner.card,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.raised } },
		color: color.fg,
		textDecoration: "none",
		transitionProperty: "background-color, border-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	cardAsk: { borderStyle: "dashed", backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } } },
	cardIcon: {
		display: "grid",
		placeItems: "center",
		gridRow: "span 2",
		inlineSize: 40,
		blockSize: 40,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
	},
	cardName: { fontSize: font.base, fontWeight: weight.semibold, display: "flex", alignItems: "center", gap: space.xs, minInlineSize: 0 },
	cardText: { fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	cardArrow: { display: "inline-flex", color: color.faint, marginInlineStart: "auto" },
	tag: { fontSize: font.xs, color: color.muted, fontWeight: weight.medium },
	people: {
		display: "grid",
		columnGap: space.xl,
		rowGap: { default: space.xxl, "@container (min-width: 768px)": 40 },
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (min-width: 768px) and (max-width: 1023.98px)": "repeat(3, minmax(0, 1fr))", "@container (min-width: 1024px)": "repeat(4, minmax(0, 1fr))" },
	},
	person: { display: "grid", gap: space.xs, justifyItems: "start", alignContent: "start", minInlineSize: 0 },
	personAvatar: { marginBlockEnd: space.md },
	personName: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	personRole: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	personBio: { margin: 0, marginBlockStart: space.xs, fontSize: font.sm, lineHeight: leading.body, color: color.muted, maxInlineSize: "32ch" },
})

// ---------------------------------------------------------------------------

export interface FaqItem {
	readonly question: string
	readonly answer: string
}

const questions = <M>(h: Html.H<M>, key: string, items: ReadonlyArray<FaqItem>, open: ReadonlyArray<string>, onOpenChange: (open: ReadonlyArray<string>) => M) =>
	Accordion(h, {
		key,
		items: items.map((item) => ({ value: item.question, title: item.question })),
		open,
		onOpenChange,
		headingLevel: 3,
		style: styles.faqItems,
		panel: (item) => h.p.attrs(sx(styles.faqAnswer)).children(items.find((q) => q.question === item.value)?.answer ?? ""),
	})

const FaqQuestionsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ Toggled: { open: Schema.Array(Schema.String) } })

/** The questions keeping their own open state, for a page with no Model of its own. */
const FaqQuestions = /* @__PURE__ */ Html.component({
	name: "FaqQuestions",
	props: Schema.Struct({ id: Schema.String, items: Schema.Array(Schema.Struct({ question: Schema.String, answer: Schema.String })) }),
	model: Schema.Struct({ open: Schema.Array(Schema.String) }),
	message: FaqQuestionsMessage,
}).make({
	init: () => ({ open: [] }),
	update: { Toggled: ($, { open }) => $.evolve({ open }) },
	view: (h, model) => questions(h, h.props.id, h.props.items, model.open, (open) => FaqQuestionsMessage.Toggled({ open })),
})

/**
 * The questions people ask before they buy, beside the section's header on a wide screen. Without
 * `open`, the questions keep their own state; pass `open` and `onOpenChange` to keep it yourself.
 */
export const Faq = <M>(
	h: Html.H<M>,
	options: Header & {
		readonly items: ReadonlyArray<FaqItem>
		/** under the header: "Write to us" for questions not on the list */
		readonly contact?: Action
	} & (
		| {
				/** the open questions, when the caller keeps them */
				readonly open: ReadonlyArray<string>
				readonly onOpenChange: (open: ReadonlyArray<string>) => M
			}
		| { readonly open?: undefined; readonly onOpenChange?: undefined }
	),
) => {
	const id = options.id ?? "faq-title"
	return Section(h, {
		labelledBy: id,
		...optional("muted", options.muted),
		children: h.div.attrs(sx(styles.faq)).children(
			h.div.attrs(sx(styles.faqHeader)).children(headerOf(h, id, options, false, options.contact === undefined ? undefined : ArrowLink(h, options.contact))),
			options.open === undefined
				? FaqQuestions(h, { key: id, props: { id, items: options.items } })
				: questions(h, id, options.items, options.open, options.onOpenChange),
		),
	})
}

/** The page's last push: a headline, a line and the actions, on the brand's band or on the panel. */
export const CtaBanner = <M>(h: Html.H<M>, options: Header & { readonly primary: Action; readonly secondary?: Action; readonly brand?: boolean }) => {
	const id = options.id ?? "cta-title"
	const brand = options.brand === true
	return Section(h, {
		labelledBy: id,
		...optional("muted", options.muted),
		children: h.div.attrs(sx(styles.cta, brand && styles.ctaBrand)).children(
			h.div.attrs(sx(styles.ctaCopy)).children(
				h.h2.attrs({ id, ...sx(sectionStyles.title, styles.ctaTitle) }).children(options.title),
				options.lede !== undefined && h.p.attrs(sx(styles.ctaLede, brand && styles.ctaLedeBrand)).children(options.lede),
			),
			h.div.attrs(sx(styles.ctaActions)).children(
				ActionLink(h, options.primary, { primary: true, style: brand ? styles.brandPrimary : null }),
				options.secondary !== undefined && ActionLink(h, options.secondary, { style: brand ? styles.brandSecondary : null }),
			),
		),
	})
}

/** What the newsletter sends and how often, beside the form to get it. */
export const Newsletter = <M>(h: Html.H<M>, options: Header & { readonly form: View.Content<M> }) => {
	const id = options.id ?? "newsletter-title"
	return Section(h, {
		labelledBy: id,
		...optional("muted", options.muted),
		children: h.div.attrs(sx(styles.newsletter)).children(headerOf(h, id, options), options.form),
	})
}

// ---------------------------------------------------------------------------

export interface ComparisonColumn {
	readonly id: string
	readonly label: string
	/** the product's own column, tinted */
	readonly ours?: boolean
}

export interface ComparisonRow {
	readonly label: string
	/** per column id: a check, a dash, or words */
	readonly values: Readonly<Record<string, boolean | string>>
}

/**
 * The product against the other ways to do the job. The table scrolls sideways on a phone, its
 * first column staying put, and can be scrolled from the keyboard.
 */
export const Comparison = <M>(
	h: Html.H<M>,
	options: Header & {
		readonly columns: ReadonlyArray<ComparisonColumn>
		readonly groups: ReadonlyArray<{ readonly title: string; readonly rows: ReadonlyArray<ComparisonRow> }>
	},
) => {
	const id = options.id ?? "comparison-title"
	const cell = (value: boolean | string | undefined) =>
		value === true
			? h.span.attrs({ role: "img", "aria-label": "Yes", ...sx(styles.yes) }).children(PathIcon(h, checkIcon, 18))
			: value === false || value === undefined
				? h.span.attrs({ role: "img", "aria-label": "No", ...sx(styles.no) }).children("—")
				: value
	return Section(h, {
		labelledBy: id,
		...optional("muted", options.muted),
		children: [
			headerOf(h, id, options, true),
			h.div.attrs({ tabindex: "0", role: "region", "aria-labelledby": id, ...sx(styles.tableWrap) }).children(
				h.table.attrs(sx(styles.table)).children(
					h.thead.children(
						h.tr.children(
							h.td.attrs(sx(styles.th, styles.rowHead)),
							options.columns.map((column) => h.th.key(column.id).attrs({ scope: "col", ...sx(styles.th, column.ours && styles.ours) }).children(column.label)),
						),
					),
					options.groups.map((group) =>
						h.tbody.key(group.title).children(
							h.tr.children(h.th.attrs({ scope: "colgroup", colspan: String(options.columns.length + 1), ...sx(styles.group) }).children(group.title)),
							group.rows.map((row) =>
								h.tr.key(row.label).children(
									h.th.attrs({ scope: "row", ...sx(styles.rowHead) }).children(row.label),
									options.columns.map((column) =>
										h.td.key(column.id).attrs(sx(styles.td, column.ours && styles.ours)).children(cell(row.values[column.id])),
									),
								),
							),
						),
					),
				),
			),
		],
	})
}

// ---------------------------------------------------------------------------

export interface Integration {
	readonly name: string
	readonly description: string
	readonly href: string
	/** an icon's name from the blocks' set: "branch", "chat" */
	readonly icon: IconPaths
	/** a word after the name: "Beta" */
	readonly tag?: string
}

/** What the product connects to, each a link to its setup, and a card to ask for one. */
export const Integrations = <M>(h: Html.H<M>, options: Header & { readonly items: ReadonlyArray<Integration>; readonly request?: Action }) => {
	const id = options.id ?? "integrations-title"
	return Section(h, {
		labelledBy: id,
		...optional("muted", options.muted),
		children: [
			headerOf(h, id, options, true),
			h.ul.attrs(sx(sectionStyles.list, styles.cards)).children(
				options.items.map((item) =>
					h.li.key(item.name).children(
						h.a.attrs({ href: item.href, ...sx(styles.card) }).children(
							h.span.attrs(sx(styles.cardIcon)).children(PathIcon(h, item.icon, 20)),
							h.span.attrs(sx(styles.cardName)).children(
								item.name,
								item.tag !== undefined && h.span.attrs(sx(styles.tag)).children(item.tag),
								h.span.attrs(sx(styles.cardArrow, sectionStyles.arrowFlip)).children(PathIcon(h, arrowRightIcon, 14)),
							),
							h.span.attrs(sx(styles.cardText)).children(item.description),
						),
					),
				),
				options.request !== undefined && h.li.key("request").children(
					h.a.attrs({ href: options.request.href, ...sx(styles.card, styles.cardAsk) }).children(
						h.span.attrs(sx(styles.cardIcon)).children(PathIcon(h, plusIcon, 20)),
						h.span.attrs(sx(styles.cardName)).children(options.request.label),
						h.span.attrs(sx(styles.cardText)).children("Tell us what you use. We build the most asked for first."),
					),
				),
			),
		],
	})
}

// ---------------------------------------------------------------------------

export interface Person {
	readonly name: string
	readonly role: string
	/** a portrait's URL; initials stand in without one */
	readonly avatar?: string
	readonly bio?: string
}

/** The people, two to a row on a phone and four on a wide screen, with a link to open roles. */
export const Team = <M>(h: Html.H<M>, options: Header & { readonly people: ReadonlyArray<Person>; readonly hiring?: Action }) => {
	const id = options.id ?? "team-title"
	return Section(h, {
		labelledBy: id,
		...optional("muted", options.muted),
		children: [
			headerOf(h, id, options, false, options.hiring === undefined ? undefined : ArrowLink(h, options.hiring)),
			h.ul.attrs(sx(sectionStyles.list, styles.people)).children(
				options.people.map((person) =>
					h.li.key(person.name).attrs(sx(styles.person)).children(
						Avatar(h, { key: person.name, id: person.name, name: person.name, size: "xl", decorative: true, style: styles.personAvatar, ...optional("image", person.avatar) }),
						h.h3.attrs(sx(styles.personName)).children(person.name),
						h.p.attrs(sx(styles.personRole)).children(person.role),
						person.bio !== undefined && h.p.attrs(sx(styles.personBio)).children(person.bio),
					),
				),
			),
		],
	})
}
