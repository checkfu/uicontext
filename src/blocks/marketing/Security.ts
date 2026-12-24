import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../tokens.stylex.ts"
import { PathIcon, checkIcon, type IconPaths } from "../saas/Icons.ts"
import { type Action, Actions, Section, SectionHeader, sectionStyles } from "./Section.ts"

// A security page for the people who sign off on a purchase: what the product does to keep data
// safe, each claim short and checkable; the other companies that handle the data, with what for and
// where; and how to report a vulnerability, with how fast you'll hear back.

export interface Practice {
	readonly icon: IconPaths
	readonly title: string
	readonly text: string
}

export interface Subprocessor {
	readonly name: string
	readonly purpose: string
	/** "EU (Frankfurt)" */
	readonly location: string
}

export interface SecurityOptions {
	readonly title: string
	readonly lede: string
	readonly practices: ReadonlyArray<Practice>
	readonly subprocessors: ReadonlyArray<Subprocessor>
	/** "Updated November 12, 2026. We email workspace owners 30 days before adding one." */
	readonly subprocessorsNote?: string
	readonly report: {
		readonly email: string
		readonly text: string
		/** "First reply within 1 business day" */
		readonly promises: ReadonlyArray<string>
	}
	/** "Request the SOC 2 report" */
	readonly primary?: Action
	readonly secondary?: Action
}

const styles = stylex.create({
	practices: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 768px) and (max-width: 1023.98px)": "repeat(2, minmax(0, 1fr))", "@container (min-width: 1024px)": "repeat(3, minmax(0, 1fr))" },
		columnGap: 32,
		rowGap: { default: space.xxl, "@container (min-width: 768px)": 40 },
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	practice: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.lg, rowGap: space.sm, alignContent: "start" },
	practiceIcon: {
		gridRow: "span 2",
		display: "grid",
		placeItems: "center",
		inlineSize: 36,
		blockSize: 36,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		color: color.brand,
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
	table: { inlineSize: "100%", minInlineSize: 520, borderCollapse: "collapse", fontSize: font.base, textAlign: "start" },
	th: { paddingBlock: space.lg, paddingInline: space.xl, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted, textAlign: "start", borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	td: { paddingBlock: space.lg, paddingInline: space.xl, color: color.muted, textAlign: "start", verticalAlign: "top", borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	first: { color: color.fg, fontWeight: `calc(${weight.medium} + 50)` },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
	block: { display: "grid", gap: space.xl },
	report: {
		display: "grid",
		gap: space.xxl,
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 1fr) minmax(0, 1fr)" },
		padding: { default: space.xxl, "@container (min-width: 768px)": 40 },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
	},
	reportCopy: { display: "grid", gap: space.lg, alignContent: "start" },
	email: { justifySelf: "start", fontSize: font.lg, fontWeight: weight.semibold, color: color.brand, textUnderlineOffset: 4, overflowWrap: "anywhere" },
	promises: { display: "grid", gap: space.lg, margin: 0, padding: 0, listStyle: "none", alignContent: "start" },
	promise: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", gap: space.md, fontSize: font.base, lineHeight: leading.body },
	check: { display: "inline-flex", color: color.success, marginBlockStart: space.xxs },
})

export const Security = <M>(h: Html.H<M>, options: SecurityOptions) =>
	h.div.children(
		Section(h, {
			labelledBy: "security-title",
			children: [
				SectionHeader(h, { id: "security-title", headingLevel: 1, eyebrow: "Security", title: options.title, lede: options.lede, actions: Actions(h, { primary: options.primary, secondary: options.secondary }) }),
				h.ul.key("practices").attrs({ "aria-label": "How we protect your data", ...sx(styles.practices) }).children(
					options.practices.map((practice) =>
						h.li.key(practice.title).attrs(sx(styles.practice)).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.practiceIcon) }).children(PathIcon(h, practice.icon, 18)),
							h.h2.attrs(sx(sectionStyles.heading)).children(practice.title),
							h.p.attrs(sx(sectionStyles.body)).children(practice.text),
						),
					),
				),
			],
		}),
		Section(h, {
			labelledBy: "security-subprocessors",
			muted: true,
			children: [
				SectionHeader(h, { id: "security-subprocessors", title: "Subprocessors", lede: "The companies that handle workspace data for us, and only for what’s listed." }),
				h.div.key("table").attrs(sx(styles.block)).children(
					h.div.attrs({ tabindex: "0", role: "region", "aria-label": "Subprocessors, scrolls sideways", ...sx(styles.tableWrap) }).children(
						h.table.attrs(sx(styles.table)).children(
							h.thead.children(h.tr.children(
								h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Company"),
								h.th.attrs({ scope: "col", ...sx(styles.th) }).children("What for"),
								h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Where"),
							)),
							h.tbody.children(options.subprocessors.map((row) =>
								h.tr.key(row.name).children(
									h.th.attrs({ scope: "row", ...sx(styles.td, styles.first) }).children(row.name),
									h.td.attrs(sx(styles.td)).children(row.purpose),
									h.td.attrs(sx(styles.td)).children(row.location),
								),
							)),
						),
					),
					options.subprocessorsNote !== undefined && h.p.attrs(sx(styles.note)).children(options.subprocessorsNote),
				),
			],
		}),
		Section(h, {
			labelledBy: "security-report",
			children: h.div.attrs(sx(styles.report)).children(
				h.div.attrs(sx(styles.reportCopy)).children(
					h.h2.attrs({ id: "security-report", ...sx(sectionStyles.title) }).children("Report a vulnerability"),
					h.p.attrs(sx(sectionStyles.body)).children(options.report.text),
					h.a.attrs({ href: `mailto:${options.report.email}`, ...sx(styles.email, sectionStyles.focus) }).children(options.report.email),
				),
				h.ul.attrs({ "aria-label": "What happens next", ...sx(styles.promises) }).children(
					options.report.promises.map((promise) =>
						h.li.key(promise).attrs(sx(styles.promise)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.check) }).children(PathIcon(h, checkIcon, 16)), promise),
					),
				),
			),
		}),
	)
