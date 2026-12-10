import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { formatRange } from "../dates/DateMath.ts"
import { formatNumber } from "../domain/Format.ts"
import type { DigestRecord, PeriodDigest as Digest } from "../domain/PeriodDigest.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { periodDigestLabels } from "../locale/en/periodDigest.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf } from "./Theme.ts"

export type { DigestRecord } from "../domain/PeriodDigest.ts"

const { t: say } = labels(periodDigestLabels)

// Period Digest on a phone: a team's week written up, with the counts, an optional summary, and what
// shipped, what's in flight, what needs attention and what was filed. The stepping buttons sit in
// the header row a thumb can reach; with `onOpen`, a record's title opens it. The rules are
// src/domain/PeriodDigest.ts; the app maps its records and keeps the period.
//
//   PeriodDigest(h, { digest: digestOf(records, model.period, now), onPrevious: Msg.Shifted({ by: -1 }), onOpen: (id) => Msg.Opened({ id }) })

export interface DigestNote {
	readonly id: string
	readonly heading: string
	readonly lines: ReadonlyArray<string>
}

export interface PeriodDigestOptions<M> {
	readonly digest: Digest
	/** the period's dates by default */
	readonly heading?: string | undefined
	readonly summary?: string | null | undefined
	readonly notes?: ReadonlyArray<DigestNote> | undefined
	/** rows a section shows before "and N more"; 8 by default */
	readonly limit?: number | undefined
	readonly onPrevious?: M | undefined
	readonly onNext?: M | undefined
	/** a record's title was pressed: its id */
	readonly onOpen?: ((id: string) => M) | undefined
	readonly locale?: string | undefined
	readonly testID?: string | undefined
}

type Row = Pick<DigestRecord, "id" | "title" | "meta"> & { readonly reason?: string | undefined; readonly urgent?: boolean | undefined; readonly opens?: boolean | undefined }

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	heading: { ...t.type.control, fontSize: t.font.lg, fontWeight: t.weight.semibold, color: t.color.fg, flex: 1, fontVariant: ["tabular-nums"] },
	soFar: { ...t.type.meta, color: t.color.muted },
	counts: { flexDirection: "row", gap: t.space.sm },
	count: { flex: 1, gap: t.space.xxs, padding: t.space.md, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	countValue: { ...t.type.control, fontSize: t.font.lg, fontWeight: t.weight.semibold, color: t.color.fg, fontVariant: ["tabular-nums"] },
	countName: { ...t.type.meta, color: t.color.muted },
	summary: { ...t.type.body, color: t.color.fg },
	section: { gap: t.space.xs },
	title: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	row: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm, minHeight: t.density.control - 8 },
	name: { ...t.type.body, color: t.color.fg, flexShrink: 1 },
	link: { ...t.type.body, color: t.color.accent, flexShrink: 1 },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	reason: { ...t.type.meta, color: t.color.muted, marginStart: "auto" },
	urgent: { color: t.color.danger },
	quiet: { ...t.type.body, color: t.color.muted },
} as const))

export const PeriodDigest = <M>(h: Native.H<M>, options: PeriodDigestOptions<M>) => {
	const s = styles(themeOf(h))
	const { digest } = options
	const locale = options.locale ?? localeRead(h)?.locale
	const limit = options.limit ?? 8
	const onOpen = options.onOpen
	const stepping = options.onPrevious !== undefined || options.onNext !== undefined

	const row = (item: Row) => h.view.key(item.id).style(s.row).children(
		item.meta !== undefined && h.text.style(s.meta).children(item.meta),
		onOpen === undefined || item.opens === false
			? h.text.style(s.name).prop("numberOfLines", 1).children(item.title)
			: Pressable(h, { onPress: onOpen(item.id) }).prop("role", "link").prop("testID", `digest-open-${item.id}`)
				.children(h.text.style(s.link).prop("numberOfLines", 1).children(item.title)),
		item.reason !== undefined && h.text.style(item.urgent === true ? { ...s.reason, ...s.urgent } : s.reason).children(item.reason),
	)
	const section = (id: string, heading: string, empty: string, items: ReadonlyArray<Row>) =>
		h.view.key(id).style(s.section).children(
			h.text.style(s.title).prop("role", "heading").children(heading),
			items.length === 0 ? h.text.style(s.quiet).children(empty) : h.view.children(
				...items.slice(0, limit).map(row),
				items.length > limit && h.text.key("more").style(s.meta).children(say(h, "periodDigest.more", { n: formatNumber(items.length - limit, locale) })),
			),
		)
	const counts = [
		["shipped", say(h, "periodDigest.shipped"), digest.shipped.length],
		["inFlight", say(h, "periodDigest.inFlight"), digest.inFlight.length],
		["attention", say(h, "periodDigest.attention"), digest.attention.length],
	] as const

	return h.view.style(s.root).prop("testID", options.testID).children(
		h.view.style(s.head).children(
			h.text.style(s.heading).prop("role", "heading").prop("accessibilityLiveRegion", stepping ? "polite" : "none").children(
				options.heading ?? formatRange(digest.period, locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }),
			),
			digest.going && h.text.style(s.soFar).children(say(h, "periodDigest.soFar")),
			stepping && Button(h, { label: say(h, "periodDigest.previous"), iconOnly: true, size: "sm", emphasis: "ghost", icon: Icon(h, "back", 18), disabled: options.onPrevious === undefined, ...(options.onPrevious === undefined ? {} : { onPress: options.onPrevious }), testID: "digest-previous" }),
			stepping && Button(h, { label: say(h, "periodDigest.next"), iconOnly: true, size: "sm", emphasis: "ghost", icon: Icon(h, "forward", 18), disabled: options.onNext === undefined, ...(options.onNext === undefined ? {} : { onPress: options.onNext }), testID: "digest-next" }),
		),
		h.view.style(s.counts).children(...counts.map(([key, label, n]) =>
			h.view.key(key).style(s.count).prop("accessible", true).prop("accessibilityLabel", `${label}: ${formatNumber(n, locale)}`).children(
				h.text.style(s.countValue).children(formatNumber(n, locale)),
				h.text.style(s.countName).prop("numberOfLines", 1).children(label),
			))),
		options.summary !== undefined && options.summary !== null && options.summary !== "" && h.text.style(s.summary).children(options.summary),
		section("shipped", say(h, "periodDigest.shipped"), digest.going ? say(h, "periodDigest.noneShippedYet") : say(h, "periodDigest.noneShipped"), digest.shipped),
		section("in-flight", say(h, "periodDigest.inFlight"), say(h, "periodDigest.noneInFlight"), digest.inFlight),
		section("attention", say(h, "periodDigest.attention"), say(h, "periodDigest.noneAttention"), digest.attention.map(({ record, reason, days }) => ({
			...record, urgent: reason === "urgent",
			reason: reason === "urgent" ? say(h, "periodDigest.urgent") : say(h, "periodDigest.stuck", { days: countLabel(h, days ?? 0, "day", locale) }),
		}))),
		section("filed", say(h, "periodDigest.filed"), say(h, "periodDigest.noneFiled"), digest.filed),
		...(options.notes ?? []).map((note) => section(`note-${note.id}`, note.heading, "", note.lines.map((title, i) => ({ id: `${note.id}-${i}`, title, opens: false })))),
	)
}
