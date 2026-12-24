import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../Sx.ts"
import { color, corner, font, leading, motion, space, stroke, weight } from "../../tokens.stylex.ts"
import { PathIcon, arrowRightIcon } from "../saas/Icons.ts"
import { type Action, ArrowLink, Section, SectionHeader, sectionStyles } from "./Section.ts"

// A careers page: how the team works, what it offers in plain numbers, and the open roles by team,
// each one link with where it's based. With no roles open it says so and offers a way to stay in
// touch, so the page never shows an empty list.

export interface Principle {
	readonly title: string
	readonly text: string
}

export interface Benefit {
	/** "Time off" */
	readonly label: string
	/** "30 days a year, plus your local public holidays" */
	readonly value: string
}

export interface Role {
	readonly title: string
	readonly team: string
	/** "Remote, UTC−1 to UTC+3" or "Lisbon" */
	readonly location: string
	readonly href: string
}

export interface CareersOptions {
	readonly title: string
	readonly lede: string
	readonly principles: ReadonlyArray<Principle>
	readonly benefits: ReadonlyArray<Benefit>
	readonly roles: ReadonlyArray<Role>
	/** "Write to us anyway": for when no role fits, or none is open */
	readonly open: Action
}

const styles = stylex.create({
	principles: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 768px) and (max-width: 1023.98px)": "repeat(2, minmax(0, 1fr))", "@container (min-width: 1024px)": "repeat(4, minmax(0, 1fr))" },
		gap: { default: space.xxl, "@container (min-width: 768px)": 32 },
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	principle: { display: "grid", gap: space.md, alignContent: "start", paddingBlockStart: space.xl, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.lineStrong },
	benefits: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 768px)": "repeat(2, minmax(0, 1fr))" },
		margin: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		overflow: "hidden",
		backgroundColor: color.line,
		gap: 1,
	},
	benefit: { display: "grid", gap: space.xs, padding: { default: space.xl, "@container (min-width: 768px)": space.xxl }, backgroundColor: color.panel, minInlineSize: 0 },
	benefitLabel: { margin: 0, fontSize: font.sm, color: color.muted },
	benefitValue: { margin: 0, fontSize: font.lg, fontWeight: `calc(${weight.medium} + 50)`, lineHeight: leading.body, textWrap: "pretty" },
	teams: { display: "grid", gap: 32, margin: 0, padding: 0, listStyle: "none" },
	team: { display: "grid", gap: space.md },
	teamName: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	roles: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	roleItem: { paddingBlock: space.xxs, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	role: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) auto", "@container (min-width: 768px)": "minmax(0, 1fr) minmax(0, 18rem) auto" },
		columnGap: space.xl,
		rowGap: space.xxs,
		alignItems: "center",
		paddingBlock: space.xl,
		paddingInline: space.md,
		marginInline: `calc(-1 * ${space.md})`,
		borderRadius: corner.control,
		color: color.fg,
		textDecoration: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.raised } },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	roleTitle: { fontSize: font.lg, fontWeight: `calc(${weight.medium} + 50)`, minInlineSize: 0, overflowWrap: "anywhere" },
	roleWhere: { gridRow: { default: "2", "@container (min-width: 768px)": "auto" }, fontSize: font.sm, color: color.muted, minInlineSize: 0 },
	roleArrow: { display: "inline-flex", gridRow: { default: "1 / span 2", "@container (min-width: 768px)": "auto" }, gridColumn: { default: "2", "@container (min-width: 768px)": "3" }, color: color.muted, transform: { default: null, ":dir(rtl)": "scaleX(-1)" } },
	none: { margin: 0, padding: space.xxl, borderRadius: `calc(${corner.card} + 4px)`, backgroundColor: color.app, color: color.muted, fontSize: font.base, lineHeight: leading.prose },
})

export const Careers = <M>(h: Html.H<M>, options: CareersOptions) => {
	const teams = [...new Set(options.roles.map((role) => role.team))]
	return h.div.children(
		Section(h, {
			labelledBy: "careers-title",
			children: [
				SectionHeader(h, { id: "careers-title", headingLevel: 1, eyebrow: "Careers", title: options.title, lede: options.lede }),
				h.ul.key("principles").attrs({ "aria-label": "How we work", ...sx(styles.principles) }).children(
					options.principles.map((principle) =>
						h.li.key(principle.title).attrs(sx(styles.principle)).children(
							h.h2.attrs(sx(sectionStyles.heading)).children(principle.title),
							h.p.attrs(sx(sectionStyles.body)).children(principle.text),
						),
					),
				),
			],
		}),
		Section(h, {
			labelledBy: "careers-benefits",
			muted: true,
			children: [
				SectionHeader(h, { id: "careers-benefits", title: "What you get", lede: "The same for everyone, written into every contract." }),
				h.dl.key("list").attrs(sx(styles.benefits)).children(
					options.benefits.map((benefit) =>
						h.div.key(benefit.label).attrs(sx(styles.benefit)).children(
							h.dt.attrs(sx(styles.benefitLabel)).children(benefit.label),
							h.dd.attrs(sx(styles.benefitValue)).children(benefit.value),
						),
					),
				),
			],
		}),
		Section(h, {
			labelledBy: "careers-roles",
			children: [
				SectionHeader(h, {
					id: "careers-roles",
					title: options.roles.length === 0 ? "No open roles right now" : `${options.roles.length} open ${options.roles.length === 1 ? "role" : "roles"}`,
					actions: ArrowLink(h, options.open),
				}),
				options.roles.length === 0
					? h.p.key("none").attrs(sx(styles.none)).children("We hire a few people a year, when a team needs one. Leave your email and we’ll write when something opens.")
					: h.ul.key("teams").attrs(sx(styles.teams)).children(
							teams.map((team) =>
								h.li.key(team).attrs(sx(styles.team)).children(
									h.h3.attrs(sx(styles.teamName)).children(team),
									h.ul.attrs(sx(styles.roles)).children(
										options.roles.filter((role) => role.team === team).map((role) =>
											h.li.key(role.title).attrs(sx(styles.roleItem)).children(
												h.a.attrs({ href: role.href, ...sx(styles.role, sectionStyles.focus) }).children(
													h.span.attrs(sx(styles.roleTitle)).children(role.title),
													h.span.attrs(sx(styles.roleWhere)).children(role.location),
													h.span.attrs({ "aria-hidden": "true", ...sx(styles.roleArrow) }).children(PathIcon(h, arrowRightIcon, 16)),
												),
											),
										),
									),
								),
							),
						),
			],
		}),
	)
}
