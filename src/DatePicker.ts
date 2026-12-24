import { UiSchema } from "effect/ui"
import { iconStroke } from "./IconStroke.ts"
import { Html } from "effect/ui/html"
import { Calendar as KitCalendar } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { DateTime, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { DateField } from "./DateField.ts"
import { anchoredTo } from "./Anchor.ts"
import {
	anchorToField,
	calendarIconPath,
	chevronPath,
	focusInto,
	showPopover,
	fromCalendarDay,
	pickerStyles,
	sheetBackdrop,
	toCalendarDay,
	todayMark,
} from "./dates/CalendarParts.ts"
import { DatePeriod, halfOf, periodEnd, quarterOf } from "./dates/Periods.ts"
import { buttonStyle } from "./Button.ts"
import { anchorName } from "./Anchor.ts"
import { color, corner, elevation, font, space, stroke, weight } from "./tokens.stylex.ts"
import {
	addYears,
	boundsOf,
	dateProblem,
	dayParts,
	firstDayOfWeek,
	firstOfMonth,
	formatDate,
	IsoDate,
	isoOf,
	monthNames,
	parseDate,
	startOfMonth,
	unavailableAround,
} from "./dates/DateMath.ts"
import { labels, localeSource, withLocale } from "./Locale.ts"
import { datePickerLabels } from "./locale/en/datePicker.ts"
import { DatePickerEvents, DatePickerProps, openingMonth, rulesOf, typedValue } from "./DatePicker.core.ts"

const { t } = labels(datePickerLabels)

export { DatePickerEvents, DatePickerProps } from "./DatePicker.core.ts"

// DatePicker: a DateField with a calendar beside it. The calendar opens from its button or with
// Alt+ArrowDown: the arrow keys move by day and week, PageUp and PageDown by month (with Shift, by
// year), Home and End to the week's ends, and Enter picks. The month and year jump from their menus,
// and a box takes typed words: "tomorrow", "next fri", "in 2 weeks". On a phone the calendar is a
// sheet from the bottom.
//
// The caller owns the value (an ISO day or null) and today, which the picker never reads from the
// clock.
//
// A date can be a span, too: give `periods` and the picker offers months, quarters, halves or years
// beside days, and the box takes "Q4" or "May 2027". The value is the span's last day, and the
// change says which span it is; pass it back as `period`. `presets` adds quick picks such as
// "End of this week".
//
// Opened from another control (`openedFrom`, a list's date cell or a property's button), it draws
// only the calendar, open at once beside that control, and asks to close after a pick.
//
// With `look: "trigger"` there's no field either, and nothing for the caller to track: its own
// button, in the `trigger` slot, opens the calendar, so a chip or a property row picks a day and keeps
// its look. Spread `datePickerTrigger(id, ...styles)` on that button, with the picker's `id`:
//
//   DatePicker(h, {
//     props: { label: "Target date", id: "target", look: "trigger", value, today },
//     onEmit: { RequestedChange: ({ value }) => Msg.PickedTarget({ value }) },
//     slots: { trigger: h.button.attrs(datePickerTrigger("target", styles.chip)).children("Dec 31") },
//   })
//
//   DatePicker(h, {
//     props: { label: "Due date", value: model.due, today: model.today },
//     onEmit: { RequestedChange: ({ value }) => Msg.PickedDue({ value }) },
//   })

const styles = stylex.create({
	root: { display: "grid", minInlineSize: 0 },
	// a trigger picker leaves its button where the caller put it
	contents: { display: "contents" },
	// a field that takes spans: the label over a button that shows the value
	spanField: { display: "grid", gap: space.xs, justifyItems: "start", minInlineSize: 0 },
	label: { fontWeight: weight.medium, fontSize: font.sm, color: color.fg },
	spanButton: { gap: space.sm, maxInlineSize: "100%" },
	spanEmpty: { color: color.muted },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
	// two months side by side; stacked on a phone
	months: { display: "flex", flexWrap: "wrap", gap: space.xl, alignItems: "start" },
	month: { display: "grid", gap: space.sm, minInlineSize: 0 },
	monthTitle: { margin: 0, paddingInline: space.xs, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	// a weekend column: a quiet band behind Saturday and Sunday
	weekend: { backgroundColor: color.hover },
	presets: { display: "flex", flexWrap: "wrap", gap: space.xxs },
	views: {
		display: "grid",
		gridAutoFlow: "column",
		gridAutoColumns: "1fr",
		gap: space.xxs,
		padding: space.xxs,
		borderRadius: corner.control,
		backgroundColor: color.hover,
		inlineSize: "100%",
		boxSizing: "border-box",
	},
	view: {
		minBlockSize: 28,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":is([aria-pressed=true])": color.raised },
		boxShadow: { default: "none", ":is([aria-pressed=true])": elevation.raised },
		color: { default: color.muted, ":is([aria-pressed=true])": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	// months, quarters, halves and years: rows of pills
	spans: { display: "grid", gap: space.xs, inlineSize: "100%" },
	spanRow: { display: "grid", gridTemplateColumns: "4.5em repeat(4, minmax(0, 1fr))", alignItems: "center", gap: space.xxs },
	spanRowHalves: { gridTemplateColumns: "4.5em repeat(2, minmax(0, 1fr))" },
	spanGrid: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: space.xxs },
	spanYear: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	pill: { inlineSize: "100%", minInlineSize: 0, paddingInline: space.xs },
	// Clear sits next to Today, after the value
	clear: { marginInlineStart: "auto" },
})

/** How a value reads in its span: "May 20, 2027", "May 2027", "Q4 2026", "H1 2027", "2027". */
export const periodLabel = <M>(h: Html.H<M>, value: IsoDate, period: DatePeriod, locale: string | undefined) => {
	const { year } = dayParts(value)
	switch (period) {
		case "day":
			return formatDate(value, locale, { month: "short", day: "numeric", year: "numeric" })
		case "month":
			return formatDate(value, locale, { month: "long", year: "numeric" })
		case "quarter":
			return t(h, "datePicker.quarterOf", { n: String(quarterOf(value)), year: String(year) })
		case "half":
			return t(h, "datePicker.halfOf", { n: String(halfOf(value)), year: String(year) })
		case "year":
			return String(year)
	}
}

/** The spans a span view offers, from the year it shows: each with its first and last day and its name. */
const spansOf = (period: Exclude<DatePeriod, "day">, year: number, months: ReadonlyArray<string>) => {
	const span = (y: number, first: number, last: number, name: string) => ({ start: firstOfMonth(y, first), end: periodEnd(firstOfMonth(y, last), "month"), name, year: y })
	switch (period) {
		case "month":
			return [{ year, items: months.map((name, i) => span(year, i + 1, i + 1, name)) }]
		case "quarter":
			return [year, year + 1, year + 2].map((y) => ({ year: y, items: [1, 2, 3, 4].map((q) => span(y, q * 3 - 2, q * 3, `Q${q}`)) }))
		case "half":
			return [year, year + 1, year + 2].map((y) => ({ year: y, items: [1, 2].map((n) => span(y, n * 6 - 5, n * 6, `H${n}`)) }))
		case "year":
			return [{ year, items: Array.from({ length: 12 }, (_, i) => span(year - 4 + i, 1, 12, String(year - 4 + i))) }]
	}
}

/** How far a span view's arrows move, in years. */
const spanStep = { month: 1, quarter: 3, half: 3, year: 12 } as const


const DatePickerModel = /* @__PURE__ */ Schema.Struct({
	open: Schema.Boolean,
	/** the month the calendar shows, as its first day */
	month: Schema.NullOr(IsoDate),
	/** what's typed in the words box */
	text: Schema.String,
	/** the span the calendar shows while open: null for the value's own */
	view: Schema.NullOr(DatePeriod),
	/** opened from another control, and shut since: it waits for the caller to stop drawing it */
	shut: Schema.optional(Schema.Boolean),
})

const DatePickerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledCalendar: { open: Schema.Boolean },
	CommittedField: { value: Schema.NullOr(Schema.String) },
	RequestedOpenField: {},
	PickedDay: { date: Schema.DateTimeUtc },
	RequestedMonth: { month: Schema.DateTimeUtc },
	PickedMonthOption: { month: Schema.String },
	PickedYearOption: { year: Schema.String },
	UpdatedText: { text: Schema.String },
	SubmittedText: {},
	ClickedToday: {},
	ClickedDone: {},
	/** an agent sets the date: an ISO day, words, or "" to clear */
	TypedDate: { text: Schema.String },
	PickedView: { period: DatePeriod },
	PickedSpan: { value: IsoDate, period: DatePeriod },
	PickedPreset: { words: Schema.String },
	/** the span view's arrows: years back (-1) or on (1) */
	SteppedSpans: { by: Schema.Literals([-1, 1]) },
})
type DatePickerMessage = typeof DatePickerMessage.Type

/**
 * What a `look: "trigger"` picker's button carries: it opens the calendar, and the calendar hangs
 * under it. `id` is the picker's `id`; `styles` are the button's own.
 */
export const datePickerTrigger = (id: string, ...styles: ReadonlyArray<Style>) => ({
	type: "button",
	popovertarget: `${id}-calendar`,
	"aria-haspopup": "dialog",
	"data-field-control": id,
	...sx(...styles, anchorName(id)),
}) as const

const idOf = (props: DatePickerProps) => props.id ?? `date-${(props.name ?? props.label).toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-")}`

/** Agents read the date and its limits, and set it as a person types it. */
const DatePickerAgent = Agent.contract({
	component: "DatePicker",
	message: DatePickerMessage,
	id: (props: DatePickerProps) => `date-picker:${idOf(props)}`,
	label: (_model: typeof DatePickerModel.Type, props) => props.label,
	snapshot: {
		schema: Schema.Struct({ value: Schema.NullOr(Schema.String), today: Schema.String, min: Schema.NullOr(Schema.String), max: Schema.NullOr(Schema.String) }),
		from: (_model, props) => ({ value: props.value, today: props.today, min: props.min ?? null, max: props.max ?? null }),
	},
	actions: {
		TypedDate: {
			description: "Set the date: an ISO day (2026-12-04), words such as \"next fri\" (or, where it takes spans, \"Q4\" and \"May 2027\"), or \"\" to clear",
			enabled: (_model, props) => props.disabled !== true && props.readOnly !== true,
			check: (_model, props, message: { readonly text: string }) => {
				if (message.text.trim() === "") return undefined
				const typed = typedValue(message.text, props)
				return typed === null ? `${message.text} isn't a date.` : dateProblem(typed.value, rulesOf(props), props.locale) ?? undefined
			},
			settled: (_model, props, message: { readonly text: string }) =>
				props.value === (message.text.trim() === "" ? null : (typedValue(message.text, props)?.value ?? null)),
		},
	},
})

export const DatePicker = /* @__PURE__ */ Html.component({
	name: "DatePicker",
	props: DatePickerProps,
	model: DatePickerModel,
	message: DatePickerMessage,
	events: DatePickerEvents,
	reads: { locale: localeSource },
	slots: ["trigger"],
	restore: (model) => ({ ...model, open: false }),
}).make({
	init: () => ({ open: false, month: null, text: "", view: null }),
	subscriptions: ($) => [DatePickerAgent($)],
	update: ($, message: DatePickerMessage) => {
		const p = withLocale($, $.props)
		const opened = () => $.evolve({ open: true, month: openingMonth(p), text: "", view: null }).run(focusInto(`${idOf(p)}-calendar`))
		const spans = (p.periods ?? []).length > 0
		const borrowed = p.openedFrom !== undefined
		// opened from another control, a shut calendar asks that control to take over again
		const shut = () => $.evolve({ open: false, text: "", shut: true }).emit(DatePickerEvents.RequestedClose())
		const pick = (value: IsoDate | null, period: DatePeriod = "day") => {
			const closed = $.evolve({ open: false, text: "", ...(borrowed ? { shut: true } : {}) })
			const changed = value === p.value && (!spans || period === (p.period ?? "day")) ? closed : closed.emit(DatePickerEvents.RequestedChange(spans ? { value, period } : { value }))
			return borrowed ? changed.emit(DatePickerEvents.RequestedClose()) : changed
		}
		const shown = $.model.month ?? openingMonth(p)
		switch (message._tag) {
			case "ToggledCalendar":
				if (message.open === $.model.open) return $.model
				return message.open ? opened() : borrowed ? shut() : $.evolve({ open: false })
			case "RequestedOpenField":
				return p.disabled === true || $.model.open ? $.model : $.run(showPopover(`${idOf(p)}-calendar`))
			case "CommittedField":
				return message.value === p.value ? $.model : $.emit(DatePickerEvents.RequestedChange({ value: message.value }))
			case "PickedDay":
				return p.readOnly === true ? $.model : pick(fromCalendarDay(message.date))
			case "RequestedMonth":
				return $.evolve({ month: fromCalendarDay(message.month) })
			case "PickedMonthOption": {
				const { year } = dayParts(shown)
				return $.evolve({ month: isoOf(year, Number(message.month), 1) ?? shown })
			}
			case "PickedYearOption": {
				const { month } = dayParts(shown)
				return $.evolve({ month: isoOf(Number(message.year), month, 1) ?? shown })
			}
			case "UpdatedText": {
				const typed = typedValue(message.text, p)
				// the calendar follows what's typed, so the day (or span) shows before Enter
				return $.evolve({
					text: message.text,
					month: typed === null ? $.model.month : startOfMonth(typed.value),
					view: typed === null || !spans ? $.model.view : typed.period,
				})
			}
			case "SubmittedText":
			case "TypedDate": {
				if (p.disabled === true || p.readOnly === true) return $.model
				const text = message._tag === "TypedDate" ? message.text : $.model.text
				if (text.trim() === "") return message._tag === "TypedDate" ? pick(null) : $.model
				const typed = typedValue(text, p)
				if (typed === null || dateProblem(typed.value, rulesOf(p), p.locale) !== null) return $.model
				return pick(typed.value, typed.period)
			}
			case "PickedView":
				return $.evolve({ view: message.period })
			case "PickedSpan":
				return p.readOnly === true ? $.model : pick(message.value, message.period)
			case "PickedPreset": {
				const day = parseDate(message.words, { locale: p.locale, today: p.today, firstDay: p.firstDayOfWeek })
				return day === null || p.readOnly === true || dateProblem(day, rulesOf(p), p.locale) !== null ? $.model : pick(day)
			}
			case "SteppedSpans": {
				const period = $.model.view ?? p.period ?? "day"
				return period === "day" ? $.model : $.evolve({ month: addYears(shown, message.by * spanStep[period]) })
			}
			case "ClickedToday":
				return dateProblem(p.today, rulesOf(p), p.locale) === null && p.readOnly !== true ? pick(p.today) : $.model
			case "ClickedDone":
				return borrowed ? shut() : $.evolve({ open: false })
		}
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const id = idOf(p)
		const popoverId = `${id}-calendar`
		// opened from another control: no field, and the calendar hangs from that control
		const from = p.openedFrom
		// closed, the calendar already follows the value, so opening doesn't move it under the focus
		const month = (model.open ? model.month : null) ?? openingMonth(p)
		const { min, max } = boundsOf(rulesOf(p))
		const shownYear = dayParts(month).year
		const todayYear = dayParts(p.today).year
		const firstYear = Math.min(min === null ? todayYear - 100 : dayParts(min).year, shownYear)
		const lastYear = Math.max(max === null ? todayYear + 20 : dayParts(max).year, shownYear)
		const months = monthNames(p.locale)
		const typed = model.text.trim() === "" ? null : parseDate(model.text, { locale: p.locale, today: p.today, firstDay: p.firstDayOfWeek })
		const typedProblem = typed === null ? null : dateProblem(typed, rulesOf(p), p.locale)
		const todayAllowed = dateProblem(p.today, rulesOf(p), p.locale) === null
		const periods = p.periods ?? []
		const spans = periods.length > 0
		const valuePeriod = p.period ?? "day"
		// open, the switch's choice; closed, the value's own span, so opening starts there
		const wanted = (model.open ? model.view : null) ?? valuePeriod
		const shownPeriod = !spans || periods.includes(wanted) ? wanted : periods[0]!
		const typedSpan = spans && model.text.trim() !== "" ? typedValue(model.text, p) : null
		const valueText = p.value === null ? null : periodLabel(h, p.value, valuePeriod, p.locale)
		const icon = (d: string, flip = false) =>
			h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w150, flip && pickerStyles.flip) }).children(h.path.attrs({ d }))

		const trigger = h.button
			.attrs({
				type: "button",
				popovertarget: popoverId,
				"aria-label": t(h, "datePicker.chooseLabel", { label: p.label.toLowerCase() }),
				"aria-haspopup": "dialog",
				"aria-expanded": model.open ? "true" : "false",
				title: t(h, "datePicker.openCalendarAlt"),
				...sx(pickerStyles.trigger),
			})
			.disabled(p.disabled === true)
			.children(icon(calendarIconPath))

		const field = spans
			? h.div.attrs(sx(styles.spanField)).children(
					h.span.attrs({ id: `${id}-label`, ...sx(styles.label, p.hideLabel === true && visuallyHidden) }).children(p.label),
					h.button
						.attrs({
							type: "button",
							id,
							popovertarget: popoverId,
							"aria-haspopup": "dialog",
							"aria-expanded": model.open ? "true" : "false",
							"aria-labelledby": `${id}-label ${id}`,
							"data-field-control": id,
							...sx(...buttonStyle({ emphasis: "outline", style: styles.spanButton }), anchorName(id)),
						})
						.disabled(p.disabled === true)
						.children(icon(calendarIconPath), h.span.attrs(sx(valueText === null && styles.spanEmpty)).children(valueText ?? t(h, "datePicker.noDate"))),
					p.description !== undefined && h.p.attrs(sx(styles.hint)).children(p.description),
				)
			: null
		const spanView = (period: Exclude<DatePeriod, "day">) => {
			const year = dayParts(month).year
			const rows = spansOf(period, year, monthNames(p.locale, "short"))
			const first = rows[0]!.items[0]!.year
			const last = rows.at(-1)!.items.at(-1)!.year
			const pill = (item: (typeof rows)[number]["items"][number]) => {
				const selected = p.value !== null && valuePeriod === period && periodEnd(p.value, period) === item.end
				const outside = (min !== null && item.end < min) || (max !== null && item.start > max)
				const typedHere = typedSpan !== null && typedSpan.period === period && typedSpan.value === item.end
				return h.button
					.key(item.end)
					.attrs({
						type: "button",
						"aria-pressed": selected ? "true" : "false",
						"aria-label": periodLabel(h, item.end, period, p.locale),
						"data-selected": selected || typedHere ? "" : undefined,
						"data-today": p.today >= item.start && p.today <= item.end ? "" : undefined,
						...sx(pickerStyles.day, styles.pill),
					})
					.disabled(outside || p.readOnly === true || p.disabled === true)
					.on("click", DatePickerMessage.PickedSpan({ value: item.end, period }))
					.children(item.name)
			}
			return h.div.attrs({ role: "group", "aria-label": viewNames[period], ...sx(styles.spans) }).children(
				h.div.attrs(sx(pickerStyles.header)).children(
					h.h2.attrs({ "aria-live": "polite", ...sx(pickerStyles.title) }).children(first === last ? String(first) : `${first}–${last}`),
					h.button.attrs({ type: "button", "aria-label": t(h, "datePicker.earlier"), ...sx(pickerStyles.nav) }).on("click", DatePickerMessage.SteppedSpans({ by: -1 })).children(icon(chevronPath.previous, true)),
					h.button.attrs({ type: "button", "aria-label": t(h, "datePicker.later"), ...sx(pickerStyles.nav) }).on("click", DatePickerMessage.SteppedSpans({ by: 1 })).children(icon(chevronPath.next, true)),
				),
				period === "quarter" || period === "half"
					? rows.map((row) =>
							h.div.key(String(row.year)).attrs(sx(styles.spanRow, period === "half" && styles.spanRowHalves)).children(h.span.attrs(sx(styles.spanYear)).children(String(row.year)), ...row.items.map(pill)),
						)
					: h.div.attrs(sx(styles.spanGrid)).children(...rows[0]!.items.map(pill)),
			)
		}
		const viewNames: Record<DatePeriod, string> = {
			day: t(h, "datePicker.day"),
			month: t(h, "datePicker.month"),
			quarter: t(h, "datePicker.quarter"),
			half: t(h, "datePicker.half"),
			year: t(h, "datePicker.year"),
		}

		return h.div.attrs(sx(p.look === "trigger" && from === undefined ? styles.contents : styles.root)).children(
			from !== undefined ? null : p.look === "trigger" ? h.slots.trigger : field ?? DateField(h, {
				props: {
					value: p.value,
					today: p.today,
					label: p.label,
					id,
					...(p.locale === undefined ? {} : { locale: p.locale }),
					...(p.hideLabel === undefined ? {} : { hideLabel: p.hideLabel }),
					...(p.description === undefined ? {} : { description: p.description }),
					...(p.error === undefined ? {} : { error: p.error }),
					...(p.min === undefined ? {} : { min: p.min }),
					...(p.max === undefined ? {} : { max: p.max }),
					...(p.unavailable === undefined ? {} : { unavailable: p.unavailable }),
					...(p.name === undefined ? {} : { name: p.name }),
					...(p.required === undefined ? {} : { required: p.required }),
					...(p.disabled === undefined ? {} : { disabled: p.disabled }),
					...(p.readOnly === undefined ? {} : { readOnly: p.readOnly }),
					...(p.clearable === undefined ? {} : { clearable: p.clearable }),
				},
				onEmit: {
					Committed: ({ value }) => DatePickerMessage.CommittedField({ value }),
					RequestedOpen: () => DatePickerMessage.RequestedOpenField(),
				},
				slots: { end: trigger },
			}),
			h.div
				.attrs({ id: popoverId, role: "dialog", "aria-label": p.label, ...sx(pickerStyles.popover, sheetBackdrop, anchoredTo(from ?? id)) })
				.popover("auto", from === undefined ? model.open : model.shut !== true)
				.on("toggle", ({ open }) => DatePickerMessage.ToggledCalendar({ open }))
				.onMount(anchorToField(from ?? id))
				.children(
					h.div.attrs(sx(pickerStyles.sheetHeader)).children(
						h.h2.attrs(sx(pickerStyles.sheetTitle)).children(p.label),
						h.button.attrs({ type: "button", ...sx(pickerStyles.text) }).on("click", DatePickerMessage.ClickedDone()).children(t(h, "datePicker.done")),
					),
					h.div.attrs(sx(pickerStyles.body)).children(
						(p.presets ?? []).length > 0 && p.readOnly !== true &&
							h.div.attrs({ role: "group", "aria-label": t(h, "datePicker.quickPicks"), ...sx(styles.presets) }).children(
								...p.presets!.map((preset) =>
									h.button
										.key(preset.words)
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
										.disabled(p.disabled === true)
										.on("click", DatePickerMessage.PickedPreset({ words: preset.words }))
										.children(preset.label),
								),
							),
						periods.length > 1 &&
							h.div.attrs({ role: "group", "aria-label": t(h, "datePicker.pickBy"), ...sx(styles.views) }).children(
								...periods.map((period) =>
									h.button
										.key(period)
										.attrs({ type: "button", "aria-pressed": period === shownPeriod ? "true" : "false", ...sx(styles.view) })
										.on("click", DatePickerMessage.PickedView({ period }))
										.children(viewNames[period]),
								),
							),
						p.typing !== false && p.readOnly !== true && h.div.children(
							h.input
								.attrs({
									type: "text",
									placeholder: t(h, spans ? "datePicker.typeASpanLike" : "datePicker.typeADateLike"),
									"aria-label": t(h, "datePicker.typeADate"),
									"aria-describedby": `${id}-typed`,
									enterkeyhint: "done",
									autocomplete: "off",
									spellcheck: "false",
									...sx(pickerStyles.natural),
								})
								.value(model.text)
								.on("input", ({ value }) => DatePickerMessage.UpdatedText({ text: value }))
								.on("keydown", ({ key, composing }) => (key === "Enter" && !composing ? DatePickerMessage.SubmittedText() : undefined), { preventDefault: true }),
							h.p.attrs({ id: `${id}-typed`, "aria-live": "polite", ...sx(pickerStyles.naturalHint, model.text.trim() !== "" && (spans ? typedSpan === null : typed === null || typedProblem !== null) && pickerStyles.naturalWrong) }).children(
								model.text.trim() === ""
									? ""
									: typedSpan !== null && typedSpan.period !== "day"
										? t(h, "datePicker.formatdatePressEnterTo", { formatDate: periodLabel(h, typedSpan.value, typedSpan.period, p.locale) })
										: typed === null
											? t(h, spans ? "datePicker.notASpanYet" : "datePicker.notADateYet")
											: (typedProblem ?? t(h, "datePicker.formatdatePressEnterTo", { formatDate: formatDate(typed, p.locale, { weekday: "long", year: "numeric", month: "long", day: "numeric" }) })),
							),
						),
						shownPeriod !== "day" ? spanView(shownPeriod) : KitCalendar(h, {
							props: {
								value: p.value === null ? null : toCalendarDay(p.value),
								month: toCalendarDay(month),
								today: toCalendarDay(p.today),
								unavailable: unavailableAround(month, p.months ?? 1, p.unavailable).map(toCalendarDay),
								...(min === null ? {} : { min: toCalendarDay(min) }),
								...(max === null ? {} : { max: toCalendarDay(max) }),
								firstDayOfWeek: (p.firstDayOfWeek ?? firstDayOfWeek(p.locale)) as 0 | 1 | 2 | 3 | 4 | 5 | 6,
								...(p.months === 2 ? { months: 2 } : {}),
								...(p.locale === undefined ? {} : { locale: p.locale }),
								...(p.disabled === undefined ? {} : { disabled: p.disabled }),
								...(p.readOnly === undefined ? {} : { readOnly: p.readOnly }),
							},
							onEmit: {
								Picked: ({ date }) => DatePickerMessage.PickedDay({ date }),
								RequestedMonth: ({ month: next }) => DatePickerMessage.RequestedMonth({ month: next }),
							},
							view: (calendar) => {
								const two = calendar.months.length > 1
								const grid = (shown: (typeof calendar.months)[number]) =>
									h.div.key(shown.title).attrs(sx(styles.month)).children(
										shown.heading(h.h2.attrs(sx(two ? styles.monthTitle : visuallyHidden))).children(shown.title),
										shown.grid(h.table.attrs(sx(pickerStyles.grid))).children(
											h.thead(
												h.tr(...calendar.weekdays.map((day, index) => calendar.weekday({ element: h.th.attrs(sx(pickerStyles.weekday)), index }).children(day.short))),
											),
											h.tbody(
												...shown.weeks.map((week) =>
													h.tr.key(DateTime.formatIsoDateUtc(week[0]!)).children(
														...week.map((date) => {
															const iso = fromCalendarDay(date)
															const weekend = p.weekends === true && [0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay())
															return shown.cell({ element: h.td.attrs(sx(pickerStyles.cell, weekend && styles.weekend)), date }).children(
																shown.day({ element: h.button.attrs(sx(pickerStyles.day, todayMark)), date }).children(String(DateTime.getPartUtc(date, "day"))),
															)
														}),
													),
												),
											),
										),
									)
								return calendar.root(h.div.attrs(sx(pickerStyles.calendar))).children(
									h.div.attrs(sx(pickerStyles.header)).children(
										h.div.attrs(sx(pickerStyles.jump)).children(
											h.select
												.attrs({ "aria-label": t(h, "datePicker.month"), ...sx(pickerStyles.jumpSelect) })
												.on("change", ({ value }) => DatePickerMessage.PickedMonthOption({ month: value }))
												.children(months.map((name, i) => h.option.key(String(i)).attrs({ value: String(i + 1) }).selected(dayParts(month).month === i + 1).children(name))),
											h.select
												.attrs({ "aria-label": t(h, "datePicker.year"), ...sx(pickerStyles.jumpSelect) })
												.on("change", ({ value }) => DatePickerMessage.PickedYearOption({ year: value }))
												.children(
													Array.from({ length: lastYear - firstYear + 1 }, (_, i) => lastYear - i).map((y) =>
														h.option.key(String(y)).attrs({ value: String(y) }).selected(y === shownYear).children(String(y)),
													),
												),
										),
										calendar.previous(h.button.attrs({ "aria-label": t(h, "datePicker.previousMonth"), "aria-keyshortcuts": "PageUp", ...sx(pickerStyles.nav) })).children(icon(chevronPath.previous, true)),
										calendar.next(h.button.attrs({ "aria-label": t(h, "datePicker.nextMonth"), "aria-keyshortcuts": "PageDown", ...sx(pickerStyles.nav) })).children(icon(chevronPath.next, true)),
									),
									two ? h.div.attrs(sx(styles.months)).children(...calendar.months.map(grid)) : grid(calendar.months[0]!),
								)
							},
						}),
						h.div.attrs(sx(pickerStyles.footer)).children(
							h.span.children(p.value === null ? t(h, "datePicker.noDate") : valuePeriod === "day" ? formatDate(p.value, p.locale, { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : valueText),
							// with no field of its own, the calendar clears the value itself
							(from !== undefined || p.look === "trigger") && p.value !== null && p.clearable !== false && p.readOnly !== true &&
								h.button
									.attrs({ type: "button", ...sx(pickerStyles.text, styles.clear) })
									.disabled(p.disabled === true)
									.on("click", DatePickerMessage.TypedDate({ text: "" }))
									.children(t(h, "datePicker.clear")),
							h.button
								.attrs({ type: "button", ...sx(pickerStyles.text) })
								.disabled(!todayAllowed || p.readOnly === true || p.disabled === true)
								.on("click", DatePickerMessage.ClickedToday())
								.children(t(h, "datePicker.today")),
						),
					),
				),
		)
	},
})
