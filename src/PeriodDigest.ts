import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { formatRange } from "./dates/DateMath.ts"
import { formatNumber } from "./domain/Format.ts"
import type { DigestRecord, PeriodDigest as Digest } from "./domain/PeriodDigest.ts"
import { iconPaths } from "./icons/paths.ts"
import { countLabel, labels, localeOf } from "./Locale.ts"
import { periodDigestLabels } from "./locale/en/periodDigest.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "./tokens.stylex.ts"

export {
	type AttentionReason, type DigestRecord, type DigestState, digestOf, isLatest, type PeriodDigest as PeriodDigestData, shiftPeriod, weekOf,
} from "./domain/PeriodDigest.ts"

const { t } = labels(periodDigestLabels)

// Period Digest: a team's week (or any run of days) written up: what shipped, what's in flight, what
// needs attention and what was filed, with a count for each and an optional summary a person or a
// model wrote over them. With `onPrevious` and `onNext` it steps between periods. The rules are in
// src/domain/PeriodDigest.ts; the app maps its records and keeps the period.
//
//   PeriodDigest(h, { digest: digestOf(records, model.period, now), summary, onPrevious: Msg.Shifted({ by: -1 }), onNext: isLatest(model.period, now) ? undefined : Msg.Shifted({ by: 1 }) })

export interface DigestNote {
	readonly id: string
	readonly heading: string
	readonly lines: ReadonlyArray<string>
}

export interface PeriodDigestOptions<M> {
	readonly digest: Digest
	/** the period's dates by default: "Dec 7 – 13, 2026" */
	readonly heading?: string | undefined
	/** the heading's level, 2 by default; the sections sit one below */
	readonly headingLevel?: 2 | 3 | undefined
	/** a written lead over the sections, from a person or a model */
	readonly summary?: string | null | undefined
	/** more written sections after the four, such as project updates */
	readonly notes?: ReadonlyArray<DigestNote> | undefined
	/** rows a section shows before "and N more"; 8 by default */
	readonly limit?: number | undefined
	/** shows the period-stepping buttons; leave one out to disable it */
	readonly onPrevious?: M | undefined
	readonly onNext?: M | undefined
	readonly locale?: string | undefined
}

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, minWidth: 0 },
	head: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0 },
	heading: { margin: 0, marginInlineEnd: "auto", minWidth: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg, fontVariantNumeric: "tabular-nums" },
	soFar: { marginInlineStart: space.sm, color: color.muted, fontSize: font.sm, fontWeight: weight.regular },
	icon: { width: 15, height: 15, fill: "none", stroke: "currentColor", strokeWidth: 1.65, strokeLinecap: "round", strokeLinejoin: "round" },
	counts: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: space.sm, margin: 0 },
	count: { display: "grid", gap: space.xxs, minWidth: 0, padding: space.md, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	countName: { gridRow: "2", color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	countValue: { gridRow: "1", margin: 0, color: color.fg, fontSize: font.lg, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	summary: { margin: 0, color: color.fg, fontSize: font.sm, lineHeight: leading.body, whiteSpace: "pre-line", overflowWrap: "anywhere" },
	section: { display: "grid", gap: space.xs, minWidth: 0 },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	list: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	row: { display: "flex", alignItems: "baseline", gap: space.sm, minWidth: 0, fontSize: font.sm },
	name: {
		flexShrink: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg, textUnderlineOffset: 3,
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
	},
	meta: { flexShrink: 0, color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	reason: { flexShrink: 0, marginInlineStart: "auto", color: color.muted, fontSize: font.xs },
	urgent: { color: color.danger },
	quiet: { margin: 0, color: color.muted, fontSize: font.sm },
})

/** A row as a section shows it. */
type Row = Pick<DigestRecord, "id" | "title" | "href" | "meta"> & { readonly reason?: string | undefined; readonly urgent?: boolean | undefined }

const chevron = <M>(h: Html.H<M>, name: "back" | "forward") =>
	h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true", ...sx(styles.icon) }).children(h.path.attr("d", iconPaths[name]))

export const PeriodDigest = <M>(h: Html.H<M>, options: PeriodDigestOptions<M>) => {
	const { digest } = options
	const locale = localeOf(h, options.locale)
	const limit = options.limit ?? 8
	const level = options.headingLevel ?? 2
	const headingTag = level === 3 ? h.h3 : h.h2
	const sectionTag = level === 3 ? h.h4 : h.h3
	const number = (n: number) => formatNumber(n, locale)
	const stepping = options.onPrevious !== undefined || options.onNext !== undefined

	const more = (total: number) => total > limit && h.li.key("more").attrs(sx(styles.meta)).children(t(h, "periodDigest.more", { n: number(total - limit) }))
	const row = (item: Row) => h.li.key(item.id).attrs(sx(styles.row)).children(
		item.meta !== undefined && h.span.attrs(sx(styles.meta)).children(item.meta),
		item.href === undefined
			? h.span.attrs({ dir: "auto", ...sx(styles.name) }).children(item.title)
			: h.a.attrs({ href: item.href, dir: "auto", ...sx(styles.name) }).children(item.title),
		item.reason !== undefined && h.span.attrs(sx(styles.reason, item.urgent === true && styles.urgent)).children(item.reason),
	)
	const section = (id: string, heading: string, empty: string, items: ReadonlyArray<Row>) => {
		const headingId = h.id(`period-digest-${id}`)
		return h.section.key(id).attrs({ "aria-labelledby": headingId, ...sx(styles.section) }).children(
			sectionTag.attrs({ id: headingId, ...sx(styles.title) }).children(heading),
			items.length === 0 ? h.p.attrs(sx(styles.quiet)).children(empty) : h.ul.attrs(sx(styles.list)).children(...items.slice(0, limit).map(row), more(items.length)),
		)
	}
	const step = (message: M | undefined, label: string, icon: "back" | "forward") => {
		const button = Button(h, { size: "sm", emphasis: "ghost", iconOnly: true }).attrs({ type: "button", "aria-label": label, title: label }).disabled(message === undefined)
		return (message === undefined ? button : button.on("click", message)).children(chevron(h, icon))
	}

	return h.div.attrs(sx(styles.root)).children(
		h.div.attrs(sx(styles.head)).children(
			headingTag.attrs({ "aria-live": stepping ? "polite" : undefined, ...sx(styles.heading) }).children(
				options.heading ?? formatRange(digest.period, locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }),
				digest.going && h.span.attrs(sx(styles.soFar)).children(t(h, "periodDigest.soFar")),
			),
			stepping && step(options.onPrevious, t(h, "periodDigest.previous"), "back"),
			stepping && step(options.onNext, t(h, "periodDigest.next"), "forward"),
		),
		h.dl.attrs(sx(styles.counts)).children(
			...([["shipped", t(h, "periodDigest.shipped"), digest.shipped.length], ["inFlight", t(h, "periodDigest.inFlight"), digest.inFlight.length], ["attention", t(h, "periodDigest.attention"), digest.attention.length]] as const)
				.map(([key, label, n]) => h.div.key(key).attrs(sx(styles.count)).children(h.dt.attrs(sx(styles.countName)).children(label), h.dd.attrs(sx(styles.countValue)).children(number(n)))),
		),
		options.summary !== undefined && options.summary !== null && options.summary !== "" && h.p.attrs({ dir: "auto", ...sx(styles.summary) }).children(options.summary),
		section("shipped", t(h, "periodDigest.shipped"), digest.going ? t(h, "periodDigest.noneShippedYet") : t(h, "periodDigest.noneShipped"), digest.shipped),
		section("in-flight", t(h, "periodDigest.inFlight"), t(h, "periodDigest.noneInFlight"), digest.inFlight),
		section("attention", t(h, "periodDigest.attention"), t(h, "periodDigest.noneAttention"), digest.attention.map(({ record, reason, days }) => ({
			...record, urgent: reason === "urgent",
			reason: reason === "urgent" ? t(h, "periodDigest.urgent") : t(h, "periodDigest.stuck", { days: countLabel(h, days ?? 0, "day", locale) }),
		}))),
		section("filed", t(h, "periodDigest.filed"), t(h, "periodDigest.noneFiled"), digest.filed),
		...(options.notes ?? []).map((note) => section(`note-${note.id}`, note.heading, "", note.lines.map((title, i) => ({ id: String(i), title })))),
	)
}
