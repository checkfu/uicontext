import type * as Native from "@effect/ui-native/Native"
import { isComputedKind, type Item, type Property, type PropertyOption, type Value } from "../domain/Record.ts"
import { fileExtension, fileName, formatValue, isEmpty, listOf, optionOf, ratingMax, readValue, TITLE, valueKind } from "../domain/RecordQuery.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { propertyLabels } from "../locale/en/property.ts"
import { GlyphView, NoOne } from "./Glyph.ts"
import { mix, themed, themeOf } from "./Theme.ts"

// How each field kind's value looks on a phone: a choice as a colored pill, several as chips, a
// rating as stars, a file by its extension. The row around it names the field for a screen reader,
// so the value is drawn, not announced twice.
//
//   FieldValue(h, { property: status, value: "doing" })

const { t } = labels(propertyLabels)

const styles = themed((t) => ({
	text: { ...t.type.body, color: t.color.fg, flexShrink: 1 },
	large: { fontSize: t.font.lg },
	number: { fontVariant: ["tabular-nums"] },
	computed: { color: t.color.muted },
	empty: { color: t.color.faint },
	failed: { color: t.color.danger },
	link: { color: t.color.accent },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.xs, flexShrink: 1, minWidth: 0, maxWidth: "100%" },
	pill: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.sm, paddingVertical: t.space.xxs, borderRadius: t.corner.pill, maxWidth: "100%" },
	pillText: { ...t.type.meta, fontWeight: t.weight.medium, flexShrink: 1 },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill },
	chip: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.sm, paddingVertical: t.space.xxs, borderRadius: t.corner.tag, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, maxWidth: "100%" },
	chipText: { ...t.type.meta, color: t.color.fg, flexShrink: 1 },
	mark: { ...t.type.meta, fontSize: t.font.xxs, fontWeight: t.weight.semibold, color: t.color.muted },
	// fixed shape: a star glyph drawn at one size
	star: { fontSize: 16, color: t.color.lineStrong },
	starOn: { color: t.color.caution },
	fields: { gap: t.space.xs, marginVertical: t.space.xs },
	field: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.chip + t.space.xs },
	fieldName: { ...t.type.meta, color: t.color.muted, width: "36%", flexShrink: 0 },
	fieldValue: { flex: 1, minWidth: 0, flexDirection: "row" },
} as const))

export interface FieldValueOptions {
	/** the field the value belongs to, which decides how it's drawn */
	readonly property: Property
	/** the value to show; undefined shows it empty */
	readonly value: Value | undefined
	/** the locale numbers and dates are formatted in; the app's by default */
	readonly locale?: string | undefined
	/** an empty value shows its words ("No assignee"), as a detail screen does */
	readonly labelEmpty?: boolean | undefined
	/** Larger words, as a detail screen's values are; pills and chips keep their size. */
	readonly size?: "md" | "lg" | undefined
	/** The most chips a multi-select, relation or attachment shows before "+N"; 3 by default. */
	readonly max?: number | undefined
	/** for dense rows: a choice with a glyph or a tone shows only the glyph or its colored dot, and fewer chips show */
	readonly iconOnly?: boolean | undefined
	/** @deprecated Use `iconOnly`. */
	readonly compact?: boolean | undefined
	/** a chip's words never break over lines (a phone's chips never do: each keeps to one line and
	 * truncates); named so the web's option passes through unchanged */
	readonly wholeChips?: boolean | undefined
}

/** A choice as a pill tinted with its tone, with its glyph or a dot. */
export const Pill = <M>(h: Native.H<M>, option: PropertyOption) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const ink = option.tone === undefined ? theme.color.fg : theme.choice[option.tone]
	return h.view.style({ ...s.pill, backgroundColor: option.tone === undefined ? theme.color.hover : mix(ink, theme.color.panel, 0.16) }).children(
		option.glyph !== undefined && option.glyph._tag !== "Swatch"
			? GlyphView(h, option.glyph, 12)
			: option.tone !== undefined && h.view.style({ ...s.dot, backgroundColor: ink }),
		h.text.style({ ...s.pillText, color: option.tone === undefined ? theme.color.fg : mix(ink, theme.color.fg, 0.35) }).prop("numberOfLines", 1).children(option.label),
	)
}

/** One field's value, drawn by its kind. */
export const FieldValue = <M>(h: Native.H<M>, options: FieldValueOptions) => {
	const { property, value } = options
	const theme = themeOf(h)
	const s = styles(theme)
	const locale = options.locale ?? localeRead(h)?.locale
	const iconOnly = options.iconOnly ?? options.compact ?? false
	const max = options.max ?? (iconOnly ? 2 : 3)
	const big = options.size === "lg" ? s.large : {}
	const text = (words: string, style: object = {}) => h.text.style({ ...s.text, ...big, ...style }).prop("numberOfLines", 2).children(words)
	const chips = (items: ReadonlyArray<Native.NoTextInput<M>>, total: number) =>
		h.view.style(s.row).children(...items.slice(0, max), total > max && h.text.key(":more").style(s.mark).children(`+${total - max}`))

	if (isComputedKind(property.kind) && property.error !== undefined) return text(t(h, "property.error"), s.failed)
	if (property.kind === "rating") {
		const most = ratingMax(property)
		const n = typeof value === "number" ? Math.max(0, Math.min(most, Math.round(value))) : 0
		return h.view.style(s.row).prop("role", "img").prop("accessibilityLabel", formatValue(property, value, locale) || t(h, "property.noRating")).children(
			...Array.from({ length: most }, (_, i) => h.text.key(String(i)).style({ ...s.star, ...(i < n ? s.starOn : {}) }).children("★")),
		)
	}
	if (isEmpty(value) && property.kind !== "checkbox") {
		const words = property.empty ?? `No ${property.label.toLowerCase()}`
		const look = options.labelEmpty === true ? "label" : (property.emptyAs ?? (property.kind === "person" ? "ring" : "blank"))
		return look === "label" ? text(words, s.empty)
			: look === "dash" ? text("–", s.empty)
			: look === "ring" ? NoOne(h, words, 20)
			: null
	}
	switch (valueKind(property)) {
		case "select":
		case "person": {
			const option = optionOf(property, String(value))
			// dense: the glyph or the tone's dot stands for the choice, named for screen readers
			if (iconOnly && option !== undefined && (option.glyph !== undefined || option.tone !== undefined)) {
				return h.view.style(s.row).prop("accessible", true).prop("accessibilityLabel", option.label).children(
					option.glyph !== undefined && option.glyph._tag !== "Swatch"
						? GlyphView(h, option.glyph)
						: h.view.style({ ...s.dot, backgroundColor: option.tone === undefined ? theme.color.muted : theme.choice[option.tone] }),
				)
			}
			if (option?.tone !== undefined) return Pill(h, option)
			return h.view.style(s.row).children(option?.glyph !== undefined && GlyphView(h, option.glyph), text(option?.label ?? String(value)))
		}
		case "multiSelect": {
			const all = listOf(value)
			return chips(all.map((v) => {
				const option = optionOf(property, v)
				return h.view.key(v).children(option?.tone !== undefined ? Pill(h, option) : h.view.style(s.chip).children(
					option?.glyph !== undefined && GlyphView(h, option.glyph, 12),
					h.text.style(s.chipText).prop("numberOfLines", 1).children(option?.label ?? v),
				))
			}), all.length)
		}
		case "checkbox":
			return text(value === true ? "✓" : "")
		case "number":
			return text(formatValue(property, value, locale), s.number)
		case "url":
			// a link drops its scheme and keeps to one line, cut short rather than broken mid-word
			return h.text.style({ ...s.text, ...big, ...s.link }).prop("numberOfLines", 1).children(String(value).replace(/^https?:\/\//u, "").replace(/\/$/u, ""))
		case "email":
			return h.text.style({ ...s.text, ...big, ...s.link }).prop("numberOfLines", 1).children(String(value))
		case "phone":
			return text(String(value), { ...s.link, ...s.number })
		case "relation": {
			const ids = listOf(value)
			return chips(ids.map((id) => h.view.key(id).style(s.chip).children(
				h.text.style(s.mark).children("↗"),
				h.text.style(s.chipText).prop("numberOfLines", 1).children(optionOf(property, id)?.label ?? id),
			)), ids.length)
		}
		case "attachment": {
			const files = listOf(value)
			return chips(files.map((url) => h.view.key(url).style(s.chip).children(
				h.text.style(s.mark).children(fileExtension(url)),
				h.text.style(s.chipText).prop("numberOfLines", 1).children(fileName(url)),
			)), files.length)
		}
		default:
			return text(formatValue(property, value, locale), isComputedKind(property.kind) ? s.computed : {})
	}
}

export interface FieldRowsOptions {
	/** the fields to show, in order; the title is left out, as the screen's heading shows it */
	readonly fields: ReadonlyArray<Property>
	readonly item: Item
	readonly locale?: string | undefined
}

/**
 * A record's fields as rows, each name beside its value, read-only: the properties under a page
 * that is a database row. Each row reads as one "Status: Doing" for a screen reader.
 *
 *   FieldRows(h, { fields, item })
 */
export const FieldRows = <M>(h: Native.H<M>, options: FieldRowsOptions) => {
	const s = styles(themeOf(h))
	const locale = options.locale ?? localeRead(h)?.locale
	return h.view.style(s.fields).children(...options.fields.filter((f) => f.key !== TITLE).map((field) => {
		const value = readValue(options.item, field.key)
		const said = isEmpty(value) && field.kind !== "checkbox" ? (field.empty ?? `No ${field.label.toLowerCase()}`) : formatValue(field, value, locale)
		return h.view.key(field.key).style(s.field).prop("accessible", true).prop("accessibilityLabel", `${field.label}: ${said}`).children(
			h.text.style(s.fieldName).prop("numberOfLines", 1).children(field.label),
			h.view.style(s.fieldValue).children(FieldValue(h, { property: field, value, locale, labelEmpty: true })),
		)
	}))
}
