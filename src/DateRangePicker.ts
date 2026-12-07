import { UiSchema } from "effect/ui"
import { iconStroke } from "./IconStroke.ts"
import { Html } from "effect/ui/html"
import { RangeCalendar } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { DateTime, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { DateField } from "./DateField.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { anchorToField, calendarIconPath, chevronPath, focusById, focusInto, fromCalendarDay, pickerStyles, sheetBackdrop, toCalendarDay, todayMark } from "./dates/CalendarParts.ts"
import { safeArea } from "./safeArea.stylex.ts"
import { anchoredTo, anchorName } from "./Anchor.ts"
import {
	addMonths,
	boundsOf,
	clampDate,
	DateRange,
	daysBetween,
	firstDayOfWeek,
	formatRange,
	IsoDate,
	isUnavailable,
	orderRange,
	presetOf,
	previousPeriod,
	RangePresetId,
	rangePresets,
	startOfMonth,
	UnavailableDates,
} from "./dates/DateMath.ts"
import { only } from "./Emit.ts"
import { labels, localeSource, withLocale } from "./Locale.ts"
import { dateRangePickerLabels } from "./locale/en/dateRangePicker.ts"

const { t } = labels(dateRangePickerLabels)

// DateRangePicker: a report's period. The button shows the range, or the preset it matches ("Last
// 7 days"). It opens two months side by side: press a first day, see the range follow the pointer
// or the arrow keys, and press the last. Presets apply at once; a range picked on the calendar or
// typed into Start and End applies with Apply, so a dashboard reloads once. A comparison with the
// period before is one checkbox away.
//
// The caller owns the range and whether to compare, and passes today.
//
//   DateRangePicker(h, {
//     props: { label: "Period", value: model.range, today: model.today, offerCompare: true, compare: model.compare },
//     onEmit: { RequestedChange: ({ value, compare }) => Msg.PickedPeriod({ value, compare: compare !== null }) },
//   })

const phone = "@media (max-width: 639px)"

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minInlineSize: 0, justifyItems: "start" },
	label: { fontWeight: weight.medium, fontSize: font.sm, color: color.fg },
	hidden: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	button: {
		boxSizing: "border-box",
		display: "inline-flex",
		alignItems: "center",
		gap: space.md,
		maxInlineSize: "100%",
		minBlockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.lg,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: {
			default: color.controlLine,
			":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.controlLine} 50%, ${color.fg})` },
			":focus-visible": color.fg,
		},
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":is([aria-expanded=true])": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		textAlign: "start",
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": 0.5 },
		outline: { default: "none", ":focus-visible": "2px solid transparent" },
		boxShadow: { default: "none", ":focus-visible": `0 0 0 3px color-mix(in srgb, ${color.focusRing} 24%, transparent)` },
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "border-color, box-shadow, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	buttonInvalid: { borderColor: { default: color.danger, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.danger }, ":focus-visible": color.danger } },
	icon: { flexShrink: 0, color: color.muted },
	summary: { display: "grid", minInlineSize: 0 },
	primaryText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: weight.medium },
	secondaryText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	placeholder: { color: color.faint },
	description: { margin: 0, color: color.muted, fontSize: font.sm },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	// the popover: presets beside the calendar, or above it on a phone
	layout: { display: "flex", flexDirection: { default: "row", [phone]: "column" }, alignItems: "stretch" },
	presets: {
		display: "flex",
		flexDirection: { default: "column", [phone]: "row" },
		gap: space.xxs,
		flexShrink: 0,
		minInlineSize: { default: 148, [phone]: 0 },
		padding: { default: space.sm, [phone]: space.md },
		overflowX: { default: "visible", [phone]: "auto" },
		scrollbarWidth: "none",
		borderTopWidth: 0,
		borderInlineStartWidth: 0,
		borderInlineEndWidth: { default: 1, [phone]: 0 },
		borderBottomWidth: { default: 0, [phone]: 1 },
		borderStyle: "solid",
		borderColor: color.line,
	},
	preset: {
		display: "flex",
		alignItems: "center",
		flexShrink: 0,
		blockSize: { default: 32, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: { default: 0, [phone]: 1 },
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: { default: corner.tag, [phone]: corner.pill },
		backgroundColor: {
			default: "transparent",
			":hover:not([aria-pressed=true])": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-pressed=true])": color.selected,
		},
		color: { default: color.muted, ":is([aria-pressed=true])": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: { default: weight.regular, ":is([aria-pressed=true])": weight.medium },
		textAlign: "start",
		whiteSpace: "nowrap",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		transform: { default: null, ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	main: { display: "grid", gap: space.md, padding: { default: space.md, [phone]: space.xl }, paddingBottom: { default: space.md, [phone]: 0 }, minInlineSize: 0 },
	ends: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: space.md },
	months: { display: "flex", flexDirection: { default: "row", [phone]: "column" }, gap: { default: space.xl, [phone]: space.lg }, position: "relative" },
	month: { display: "grid", gap: space.xs, alignContent: "start" },
	monthHeader: { display: "flex", alignItems: "center", blockSize: { default: 32, "@media (pointer: coarse)": density.control } },
	monthTitle: { flexGrow: 1, margin: 0, fontSize: font.sm, fontWeight: weight.semibold, textAlign: "center" },
	// keeps the title centred when only one side has an arrow
	navSpacer: { inlineSize: { default: 32, "@media (pointer: coarse)": density.control }, flexShrink: 0 },
	compare: { display: "flex", alignItems: "center", gap: space.sm, minBlockSize: { default: 28, "@media (pointer: coarse)": density.control }, color: color.fg, cursor: "pointer" },
	checkbox: { inlineSize: 16, blockSize: 16, margin: 0, accentColor: color.accent, cursor: "pointer" },
	compareRange: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	footer: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		paddingTop: space.md,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		// on a phone the actions stay in reach while the months scroll
		position: { default: "static", [phone]: "sticky" },
		bottom: 0,
		marginInline: { default: 0, [phone]: `calc(-1 * ${space.xl})` },
		paddingInline: { default: 0, [phone]: space.xl },
		paddingBottom: { default: 0, [phone]: `max(${space.md}, ${safeArea.bottom})` },
		backgroundColor: color.overlay,
	},
	footerText: { display: "grid", gap: space.xxs, fontSize: font.sm, minInlineSize: 0 },
	count: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	actions: { display: "flex", gap: space.sm, marginInlineStart: "auto" },
})

export const DateRangePickerProps = Schema.Struct({
	/** the period, both days included, or null for none */
	value: Schema.NullOr(DateRange),
	/** today in the reader's time zone, from the app: presets end here */
	today: IsoDate,
	/** the reader's locale, for dates, month names and the week's first day */
	locale: Schema.optional(Schema.String),
	/** the visible label, which names the button and the popover */
	label: Schema.String,
	hideLabel: Schema.optional(Schema.Boolean),
	description: Schema.optional(Schema.String),
	/** the app's message about the range */
	error: Schema.optional(Schema.NullOr(Schema.String)),
	/** what the button says with no range */
	placeholder: Schema.optional(Schema.String),
	min: Schema.optional(IsoDate),
	max: Schema.optional(IsoDate),
	unavailable: Schema.optional(UnavailableDates),
	firstDayOfWeek: Schema.optional(Schema.Int),
	/** the presets offered, in order; all of them when left out, none with [] */
	presets: Schema.optional(Schema.Array(RangePresetId)),
	/** offer "Compare with the previous period" */
	offerCompare: Schema.optional(Schema.Boolean),
	/** the comparison is on */
	compare: Schema.optional(Schema.Boolean),
	id: Schema.optional(Schema.String),
	disabled: Schema.optional(Schema.Boolean),
})
export type DateRangePickerProps = typeof DateRangePickerProps.Type

const DateRangePickerModel = Schema.Struct({
	open: Schema.Boolean,
	/** the first month shown */
	month: Schema.NullOr(IsoDate),
	/** the range being picked, until Apply */
	draft: Schema.NullOr(DateRange),
	/** the comparison checkbox, until Apply */
	compare: Schema.Boolean,
})

const DateRangePickerMessage = UiSchema.TaggedEnum({
	ToggledPopover: { open: Schema.Boolean },
	PickedPreset: { preset: RangePresetId },
	PickedRangeCalendar: { start: Schema.DateTimeUtc, end: Schema.DateTimeUtc },
	RequestedMonth: { month: Schema.DateTimeUtc },
	CommittedStart: { value: Schema.NullOr(Schema.String) },
	CommittedEnd: { value: Schema.NullOr(Schema.String) },
	ToggledCompare: { checked: Schema.Boolean },
	ClickedApply: {},
	ClickedCancel: {},
	ClickedCustom: {},
	/** an agent sets the range: two ISO days, or a preset */
	PickedRange: { start: IsoDate, end: IsoDate },
})
type DateRangePickerMessage = typeof DateRangePickerMessage.Type

export const DateRangePickerEvents = UiSchema.TaggedEnum({
	/**
	 * a range was applied: store `value`, and pass `compare !== null` back as `compare`; `preset` is
	 * the preset it came from, and `compare` the period to compare with
	 */
	RequestedChange: { value: DateRange, preset: Schema.NullOr(RangePresetId), compare: Schema.NullOr(DateRange) },
})

const idOf = (props: DateRangePickerProps) => props.id ?? `range-${props.label.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-")}`

const presetsOf = (props: DateRangePickerProps) => {
	const all = rangePresets(props.today)
	const wanted = props.presets ?? all.map((p) => p.id)
	const { min, max } = boundsOf(props)
	return wanted.flatMap((id) => all.filter((p) => p.id === id))
		.map((p) => ({ ...p, range: { start: clampDate(p.range.start, min, max), end: clampDate(p.range.end, min, max) } }))
}

const plural = (n: number, locale?: string) =>
	`${new Intl.NumberFormat(locale).format(n)} ${new Intl.PluralRules(locale).select(n) === "one" ? "day" : "days"}`

/** Agents read the period and pick one as a person would: two days, applied at once. */
const DateRangePickerAgent = Agent.contract({
	component: "DateRangePicker",
	message: DateRangePickerMessage,
	id: (props: DateRangePickerProps) => `date-range:${idOf(props)}`,
	label: (_model: typeof DateRangePickerModel.Type, props) => props.label,
	snapshot: {
		schema: Schema.Struct({ value: Schema.NullOr(DateRange), today: Schema.String, presets: Schema.Array(Schema.Struct({ id: Schema.String, start: Schema.String, end: Schema.String })) }),
		from: (_model, props) => ({ value: props.value, today: props.today, presets: presetsOf(props).map((p) => ({ id: p.id, ...p.range })) }),
	},
	actions: {
		PickedRange: {
			description: "Apply a period: its first and last day as ISO days (see presets for the usual ones)",
			enabled: (_model, props) => props.disabled !== true,
			check: (_model, props, message: { readonly start: string; readonly end: string }) => {
				const { min, max } = boundsOf(props)
				if (message.start > message.end) return "The start comes after the end."
				if ((min !== null && message.start < min) || (max !== null && message.end > max)) return "That period is outside the dates allowed."
				return undefined
			},
			settled: (_model, props, message: { readonly start: string; readonly end: string }) => props.value?.start === message.start && props.value?.end === message.end,
		},
	},
})

export const DateRangePicker = Html.component({
	name: "DateRangePicker",
	props: DateRangePickerProps,
	model: DateRangePickerModel,
	message: DateRangePickerMessage,
	events: DateRangePickerEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, open: false, draft: null }),
}).make({
	init: ($) => ({ open: false, month: null, draft: null, compare: $.props.compare === true }),
	subscriptions: ($) => [DateRangePickerAgent($)],
	update: ($, message: DateRangePickerMessage) => {
		const p = withLocale($, $.props)
		const m = $.model
		const { min, max } = boundsOf(p)
		const apply = (value: DateRange, compare: boolean) => {
			const preset = presetOf(value, p.today)?.id ?? null
			return $.evolve({ open: false, draft: null, compare })
				.emit(DateRangePickerEvents.RequestedChange({ value, preset, compare: compare ? previousPeriod(value) : null }))
		}
		const firstMonth = (range: DateRange | null) => {
			// the end's month on the right, so a period that ends today shows today
			const end = clampDate(range?.end ?? p.today, min, max)
			return startOfMonth(addMonths(end, -1))
		}
		const current = m.draft ?? p.value
		switch (message._tag) {
			case "ToggledPopover":
				if (message.open === m.open) return m
				return message.open
					? $.evolve({ open: true, draft: null, month: firstMonth(p.value), compare: p.compare === true }).run(focusInto(`${idOf(p)}-popover`))
					: $.evolve({ open: false, draft: null })
			case "PickedPreset": {
				const preset = presetsOf(p).find((x) => x.id === message.preset)
				return preset === undefined ? m : apply(preset.range, m.compare)
			}
			case "PickedRangeCalendar":
				return $.evolve({ draft: { start: fromCalendarDay(message.start), end: fromCalendarDay(message.end) } })
			case "RequestedMonth":
				return $.evolve({ month: fromCalendarDay(message.month) })
			case "CommittedStart": {
				if (message.value === null) return m
				const draft = orderRange(message.value, current?.end ?? message.value)
				return $.evolve({ draft, month: startOfMonth(draft.start) })
			}
			case "CommittedEnd": {
				if (message.value === null) return m
				const draft = orderRange(current?.start ?? message.value, message.value)
				return $.evolve({ draft, month: firstMonth(draft) })
			}
			case "ToggledCompare":
				return $.evolve({ compare: message.checked })
			case "ClickedApply":
				return current === null ? $.evolve({ open: false }) : apply(current, m.compare)
			case "ClickedCancel":
				return $.evolve({ open: false, draft: null })
			case "ClickedCustom":
				return $.run(focusById(`${idOf(p)}-start-first`))
			case "PickedRange":
				return p.disabled === true || message.start > message.end ? m : apply({ start: message.start, end: message.end }, p.compare === true)
		}
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const id = idOf(p)
		const popoverId = `${id}-popover`
		const { min, max } = boundsOf(p)
		const current = model.draft ?? p.value
		const presets = presetsOf(p)
		const matched = current === null ? undefined : presets.find((x) => x.range.start === current.start && x.range.end === current.end)
		const applied = p.value === null ? undefined : presets.find((x) => x.range.start === p.value!.start && x.range.end === p.value!.end)
		// closed, the calendar already follows the value, so opening doesn't move it under the focus
		const month = (model.open ? model.month : null) ?? startOfMonth(addMonths(clampDate(p.value?.end ?? p.today, min, max), -1))
		const icon = (d: string, flip = false) =>
			h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w150, flip && pickerStyles.flip) }).children(h.path.attrs({ d }))
		const range = (r: DateRange) => formatRange(r, p.locale, { month: "short", day: "numeric", year: "numeric" })
		const compareRange = current === null ? null : previousPeriod(current)
		const dirty = model.draft !== null && (p.value === null || model.draft.start !== p.value.start || model.draft.end !== p.value.end)
		const compareChanged = model.compare !== (p.compare === true)
		const fieldProps = {
			today: p.today,
			...(p.locale === undefined ? {} : { locale: p.locale }),
			...(p.min === undefined ? {} : { min: p.min }),
			...(p.max === undefined ? {} : { max: p.max }),
			...(p.unavailable === undefined ? {} : { unavailable: p.unavailable }),
			clearable: false,
		}

		return h.div.attrs(sx(styles.root)).children(
			h.span.attrs({ id: `${id}-label`, ...sx(styles.label, p.hideLabel && styles.hidden) }).children(p.label),
			h.button
				.attrs({
					type: "button",
					popovertarget: popoverId,
					"aria-labelledby": `${id}-label ${id}-value`,
					"aria-describedby": p.description === undefined ? undefined : `${id}-description`,
					"aria-haspopup": "dialog",
					"aria-expanded": model.open ? "true" : "false",
					"data-field-control": id,
					...sx(styles.button, p.error != null && styles.buttonInvalid, anchorName(id)),
				})
				.disabled(p.disabled === true)
				.children(
					h.span.attrs(sx(styles.icon)).children(icon(calendarIconPath)),
					h.span.attrs({ id: `${id}-value`, ...sx(styles.summary) }).children(
						p.value === null
							? h.span.attrs(sx(styles.primaryText, styles.placeholder)).children(p.placeholder ?? t(h, "dateRangePicker.pickAPeriod"))
							: h.span.attrs({ title: applied?.label ?? range(p.value), ...sx(styles.primaryText) }).children(applied?.label ?? range(p.value)),
						p.value !== null && (applied !== undefined || p.compare === true) && (() => {
							// cut short in a narrow field, so the whole period is a hover away
							const secondary = [applied === undefined ? null : range(p.value), p.compare === true ? `vs ${range(previousPeriod(p.value))}` : null].filter(Boolean).join(" · ")
							return h.span.attrs({ title: secondary, ...sx(styles.secondaryText) }).children(secondary)
						})(),
					),
				),
			p.description === undefined ? null : h.p.attrs({ id: `${id}-description`, ...sx(styles.description) }).children(p.description),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.error) }).children(!(p.error == null) ? p.error : null),
			h.div
				.attrs({ id: popoverId, role: "dialog", "aria-label": p.label, ...sx(pickerStyles.popover, sheetBackdrop, anchoredTo(id)) })
				.popover("auto", model.open)
				.on("toggle", ({ open }) => DateRangePickerMessage.ToggledPopover({ open }))
				.onMount(anchorToField(id))
				.children(
					h.div.attrs(sx(pickerStyles.sheetHeader)).children(
						h.h2.attrs(sx(pickerStyles.sheetTitle)).children(p.label),
						h.button.attrs({ type: "button", ...sx(pickerStyles.text) }).on("click", DateRangePickerMessage.ClickedCancel()).children(t(h, "dateRangePicker.cancel")),
					),
					h.div.attrs(sx(styles.layout)).children(
						presets.length > 0 &&
							h.div.attrs({ role: "group", "aria-label": t(h, "dateRangePicker.presets"), ...sx(styles.presets) }).children(
								...presets.map((preset) =>
									h.button
										.key(preset.id)
										.attrs({ type: "button", "aria-pressed": matched?.id === preset.id ? "true" : "false", title: range(preset.range), ...sx(styles.preset) })
										.on("click", DateRangePickerMessage.PickedPreset({ preset: preset.id }))
										.children(preset.label),
								),
								h.button
									.key("custom")
									.attrs({ type: "button", "aria-pressed": current !== null && matched === undefined ? "true" : "false", ...sx(styles.preset) })
									.on("click", DateRangePickerMessage.ClickedCustom())
									.children(t(h, "dateRangePicker.custom")),
							),
						h.div.attrs(sx(styles.main)).children(
							h.div.attrs(sx(styles.ends)).children(
								DateField(h, {
									key: "start",
									props: { ...fieldProps, label: t(h, "dateRangePicker.start"), id: `${id}-start`, value: current?.start ?? null },
									onEmit: only({ Committed: ({ value }) => DateRangePickerMessage.CommittedStart({ value }) }),
								}),
								DateField(h, {
									key: "end",
									props: { ...fieldProps, label: t(h, "dateRangePicker.end"), id: `${id}-end`, value: current?.end ?? null },
									onEmit: only({ Committed: ({ value }) => DateRangePickerMessage.CommittedEnd({ value }) }),
								}),
							),
							RangeCalendar(h, {
								props: {
									value: current === null ? null : { start: toCalendarDay(current.start), end: toCalendarDay(current.end) },
									month: toCalendarDay(month),
									months: 2,
									today: toCalendarDay(p.today),
									...(min === null ? {} : { min: toCalendarDay(min) }),
									...(max === null ? {} : { max: toCalendarDay(max) }),
									firstDayOfWeek: (p.firstDayOfWeek ?? firstDayOfWeek(p.locale)) as 0 | 1 | 2 | 3 | 4 | 5 | 6,
									...(p.locale === undefined ? {} : { locale: p.locale }),
									...(p.disabled === undefined ? {} : { disabled: p.disabled }),
								},
								onEmit: {
									Picked: ({ start, end }) => DateRangePickerMessage.PickedRangeCalendar({ start, end }),
									RequestedMonth: ({ month: next }) => DateRangePickerMessage.RequestedMonth({ month: next }),
								},
								view: (calendar) =>
									calendar.root(h.div.attrs(sx(styles.months))).children(
										...calendar.months.map((shown, index) =>
											h.div.key(String(index)).attrs(sx(styles.month)).children(
												h.div.attrs(sx(styles.monthHeader)).children(
													index === 0
														? calendar.previous(h.button.attrs({ "aria-label": t(h, "dateRangePicker.previousMonth"), ...sx(pickerStyles.nav) })).children(icon(chevronPath.previous, true))
														: h.span.attrs(sx(styles.navSpacer)),
													shown.heading(h.h3.attrs(sx(styles.monthTitle))).children(shown.title),
													index === calendar.months.length - 1
														? calendar.next(h.button.attrs({ "aria-label": t(h, "dateRangePicker.nextMonth"), ...sx(pickerStyles.nav) })).children(icon(chevronPath.next, true))
														: h.span.attrs(sx(styles.navSpacer)),
												),
												shown.grid(h.table.attrs(sx(pickerStyles.grid))).children(
													h.thead(h.tr(...calendar.weekdays.map((day, i) => calendar.weekday({ element: h.th.attrs(sx(pickerStyles.weekday)), index: i }).children(day.short)))),
													h.tbody(
														...shown.weeks.map((week) =>
															h.tr.key(DateTime.formatIsoDateUtc(week[0]!)).children(
																...week.map((date) => {
																	const iso = fromCalendarDay(date)
																	const outside = DateTime.getPartUtc(date, "month") !== DateTime.getPartUtc(shown.month, "month")
																	return shown.cell({ element: h.td.attrs(sx(pickerStyles.cell)), date }).children(
																		shown.day({
																			element: h.button.attrs(sx(pickerStyles.day, todayMark, pickerStyles.rangeDay, outside && calendar.months.length > 1 && pickerStyles.copy)),
																			date,
																			unavailable: isUnavailable(iso, p.unavailable),
																		}).children(String(DateTime.getPartUtc(date, "day"))),
																	)
																}),
															),
														),
													),
												),
											),
										),
									),
							}),
							h.div.attrs(sx(styles.footer)).children(
								h.div.attrs(sx(styles.footerText)).children(
									h.span.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.count) }).children(!(current === null) ? `${range(current)} · ${plural(daysBetween(current), p.locale)}` : null),
current === null && h.span.attrs(sx(styles.count)).children(t(h, "dateRangePicker.pickTheFirstDay")),
									p.offerCompare === true &&
										h.label.attrs(sx(styles.compare)).children(
											h.input
												.attrs({ type: "checkbox", ...sx(styles.checkbox) })
												.checked(model.compare)
												.on("change", ({ checked }) => DateRangePickerMessage.ToggledCompare({ checked })),
											h.span.children(t(h, "dateRangePicker.compareWithThePeriod")),
											model.compare && compareRange !== null && h.span.attrs(sx(styles.compareRange)).children(range(compareRange)),
										),
								),
								h.div.attrs(sx(styles.actions)).children(
									h.button.attrs({ type: "button", ...sx(pickerStyles.text) }).on("click", DateRangePickerMessage.ClickedCancel()).children(t(h, "dateRangePicker.cancel")),
									h.button
										.attrs({ type: "button", ...sx(pickerStyles.text, pickerStyles.primary) })
										.disabled(current === null || (!dirty && !compareChanged))
										.on("click", DateRangePickerMessage.ClickedApply())
										.children(t(h, "dateRangePicker.apply")),
								),
							),
						),
					),
				),
		)
	},
})
