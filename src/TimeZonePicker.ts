import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Combobox, ComboboxChangeReason } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { keyedChange, motionStyles } from "./Motion.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { describeZone, describeZones, instantMillis, isTimeZone, searchZones, TimeZoneId, type ZoneOption } from "./dates/DateMath.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { labels, localeSource, withLocale } from "./Locale.ts"
import { timeZonePickerLabels } from "./locale/en/timeZonePicker.ts"

const { t } = labels(timeZonePickerLabels)

// TimeZonePicker: every IANA time zone, found by what people know: a city ("berlin", "são paulo"),
// a region, a zone's name ("pacific"), its abbreviation ("CET") or its offset ("+5:30", "utc-3").
// The reader's own zone comes first. Offsets and names are read at `now`, the app's instant, so
// "UTC+1" in January is "UTC+2" in July.
//
//   TimeZonePicker(h, {
//     props: { label: "Time zone", value: model.zone, now: model.now },
//     onEmit: { RequestedChange: ({ value }) => Msg.PickedZone({ value }) },
//   })

const styles = stylex.create({
	field: { display: "grid", gap: space.sm, minInlineSize: 0, alignContent: "start" },
	label: { fontWeight: weight.medium, fontSize: font.sm, color: color.fg, justifySelf: "start" },
	hidden: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	trigger: {
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		inlineSize: "100%",
		minInlineSize: 0,
		minBlockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: {
			default: color.controlLine,
			":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.controlLine} 50%, ${color.fg})` },
			":focus-visible": color.fg,
		},
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":disabled": color.raised },
		color: { default: color.fg, ":disabled": color.muted },
		fontFamily: "inherit",
		fontSize: font.base,
		textAlign: "start",
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		outline: { default: "none", ":focus-visible": "2px solid transparent" },
		boxShadow: { default: "none", ":focus-visible": `0 0 0 3px color-mix(in srgb, ${color.focusRing} 24%, transparent)` },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
	},
	globe: { flexShrink: 0, color: color.muted, display: "grid" },
	value: { flexGrow: 1, minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	offset: { flexShrink: 0, color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", overflow: "visible", outline: "none" },
	popup: {
		boxSizing: "border-box",
		display: "flex",
		flexDirection: "column",
		inlineSize: "min(max(var(--anchor-width, 20rem), 20rem), calc(100vw - 16px))",
		maxBlockSize: "min(24rem, var(--available-height, 24rem))",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		overflow: "hidden",
	},
	search: {
		boxSizing: "border-box",
		flexShrink: 0,
		inlineSize: "100%",
		blockSize: { default: `calc(${density.control} + 8px)`, "@media (pointer: coarse)": 48 },
		paddingInline: space.lg,
		borderWidth: 0,
		borderBottomWidth: stroke.control,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: "none",
		"::placeholder": { color: color.faint },
	},
	list: { overflowY: "auto", overscrollBehavior: "contain", padding: space.xs },
	groupLabel: { paddingInline: space.md, paddingTop: space.sm, paddingBottom: space.xxs, fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	item: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) auto",
		columnGap: space.md,
		alignItems: "center",
		minBlockSize: { default: `calc(${density.control} + 8px)`, "@media (pointer: coarse)": 48 },
		paddingInline: space.md,
		paddingBlock: space.xs,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
		cursor: "default",
	},
	city: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm, fontWeight: weight.medium },
	name: { gridColumn: "1", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.xs, color: color.muted },
	itemOffset: { gridColumn: "2", gridRowStart: "1", gridRowEnd: "span 2", fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", textAlign: "end" },
	empty: { paddingBlock: { default: space.lg, ":empty": 0 }, paddingInline: space.lg, fontSize: font.sm, color: color.muted },
	description: { margin: 0, color: color.muted, fontSize: font.sm },
})

export const TimeZonePickerProps = Schema.Struct({
	/** the zone, as an IANA name such as Europe/Berlin */
	value: TimeZoneId,
	/** the app's current instant (ISO), for each zone's offset and name: they change with daylight saving */
	now: Schema.String,
	/** the reader's own zone, listed first; the browser's when left out (pass it when rendering on a server) */
	localZone: Schema.optional(TimeZoneId),
	locale: Schema.optional(Schema.String),
	label: Schema.String,
	hideLabel: Schema.optional(Schema.Boolean),
	description: Schema.optional(Schema.String),
	id: Schema.optional(Schema.String),
	name: Schema.optional(Schema.String),
	disabled: Schema.optional(Schema.Boolean),
})
export type TimeZonePickerProps = typeof TimeZonePickerProps.Type

const TimeZonePickerModel = Schema.Struct({ open: Schema.Boolean, query: Schema.String, instant: Schema.Boolean })

const TimeZonePickerMessage = UiSchema.TaggedEnum({
	RequestedOpenList: { reason: ComboboxChangeReason },
	RequestedCloseList: { reason: ComboboxChangeReason },
	PickedZone: { value: Schema.NullOr(Schema.String) },
	RequestedQuery: { query: Schema.String },
})
type TimeZonePickerMessage = typeof TimeZonePickerMessage.Type

export const TimeZonePickerEvents = UiSchema.TaggedEnum({
	/** a zone was picked: store it and pass it back as `value` */
	RequestedChange: { value: TimeZoneId },
})

const idOf = (props: TimeZonePickerProps) => props.id ?? `zone-${props.label.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-")}`

/** The reader's zone, from the browser when the app doesn't say. */
export const localZoneOf = (props: { readonly localZone?: string | undefined }) => {
	if (props.localZone !== undefined) return props.localZone
	const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone
	return isTimeZone(zone) ? zone : "UTC"
}

const momentOf = (now: string) => instantMillis(now) ?? 0

/** Every zone, the reader's first, as the list's items. */
const optionsOf = (props: TimeZonePickerProps): ReadonlyArray<ZoneOption> => {
	const at = momentOf(props.now)
	const all = describeZones(at, props.locale)
	const local = localZoneOf(props)
	const own = all.find((z) => z.zone === local) ?? describeZone(local, at, props.locale)
	const picked = props.value === local || all.some((z) => z.zone === props.value) ? [] : [describeZone(props.value, at, props.locale)]
	return [own, ...picked, ...all.filter((z) => z.zone !== local)]
}

const TimeZonePickerAgent = Agent.contract({
	component: "TimeZonePicker",
	message: TimeZonePickerMessage,
	id: (props: TimeZonePickerProps) => `time-zone:${idOf(props)}`,
	label: (_model: typeof TimeZonePickerModel.Type, props) => props.label,
	snapshot: {
		schema: Schema.Struct({ value: Schema.String, offset: Schema.String, local: Schema.String }),
		from: (_model, props) => ({ value: props.value, offset: describeZone(props.value, momentOf(props.now)).offsetLabel, local: localZoneOf(props) }),
	},
	actions: {
		PickedZone: {
			description: "Pick a time zone by its IANA name, such as Europe/Berlin",
			enabled: (_model, props) => props.disabled !== true,
			check: (_model, _props, message: { readonly value: string | null }) =>
				message.value !== null && isTimeZone(message.value) ? undefined : `${message.value} isn't a time zone.`,
			settled: (_model, props, message: { readonly value: string | null }) => props.value === message.value,
		},
	},
})

export const TimeZonePicker = Html.component({
	name: "TimeZonePicker",
	props: TimeZonePickerProps,
	model: TimeZonePickerModel,
	message: TimeZonePickerMessage,
	events: TimeZonePickerEvents,
	reads: { locale: localeSource },
	restore: () => ({ open: false, query: "", instant: false }),
}).make({
	init: () => ({ open: false, query: "", instant: false }),
	subscriptions: ($) => [TimeZonePickerAgent($)],
	update: ($, message: TimeZonePickerMessage) => {
		switch (message._tag) {
			case "RequestedOpenList":
				return $.props.disabled === true ? $.model : $.evolve({ open: true, instant: keyedChange(message.reason) })
			case "RequestedCloseList":
				return $.evolve({ open: false, query: "", instant: keyedChange(message.reason) })
			case "PickedZone":
				return message.value === null || message.value === $.props.value || !isTimeZone(message.value)
					? $.evolve({ open: false, query: "" })
					: $.evolve({ open: false, query: "" }).emit(TimeZonePickerEvents.RequestedChange({ value: message.value }))
			case "RequestedQuery":
				return $.evolve({ query: message.query })
		}
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const id = idOf(p)
		const local = localZoneOf(p)
		const options = optionsOf(withLocale(h, p))
		const current = options.find((o) => o.zone === p.value) ?? describeZone(p.value, momentOf(p.now), p.locale)
		const item = (o: ZoneOption) => ({ value: o.zone, label: o.city, group: o.zone === local ? "local" : "all" })
		// only what matches, the reader's zone first; without a query, every zone
		const matches = model.query.trim() === "" ? options : searchZones(options, model.query)
		const ordered = [...matches.filter((o) => o.zone === local), ...matches.filter((o) => o.zone !== local)]
		const byZone = new Map(options.map((o) => [o.zone, o]))
		const svg = (d: string) =>
			h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round", "aria-hidden": "true", ...sx(iconStroke.w140) }).children(h.path.attrs({ d }))
		return Combobox(h, {
			props: {
				open: model.open,
				inputValue: model.query,
				items: options.map(item),
				filteredItems: ordered.map(item),
				value: p.value,
				filter: "none",
				inputInPopup: true,
				autoHighlight: true,
				side: "bottom",
				align: "start",
				sideOffset: 4,
				id: `${id}-trigger`,
				...(p.disabled === undefined ? {} : { disabled: p.disabled }),
				...(p.name === undefined ? {} : { name: p.name }),
			},
			onEmit: only({
				RequestedOpen: ({ reason }) => TimeZonePickerMessage.RequestedOpenList({ reason }),
				RequestedClose: ({ reason }) => TimeZonePickerMessage.RequestedCloseList({ reason }),
				Picked: ({ value }) => TimeZonePickerMessage.PickedZone({ value: typeof value === "string" ? value : null }),
				RequestedInputValue: ({ inputValue }) => TimeZonePickerMessage.RequestedQuery({ query: inputValue }),
			}),
			view: (combobox) =>
				h.div.attrs(sx(styles.field)).children(
					combobox.label(h.div.attrs({ id: `${id}-label`, ...sx(styles.label, p.hideLabel && styles.hidden) })).children(p.label),
					combobox.trigger(h.button.attrs({ "data-field-control": id, ...sx(styles.trigger) })).children(
						h.span.attrs(sx(styles.globe)).children(svg("M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM2 8h12M8 2c1.6 1.7 2.4 3.7 2.4 6S9.6 12.3 8 14C6.4 12.3 5.6 10.3 5.6 8S6.4 3.7 8 2z")),
						h.span.attrs(sx(styles.value)).children(current.city === current.zone ? current.zone : `${current.city}${current.region === "" ? "" : `, ${current.region}`}`),
						h.span.attrs(sx(styles.offset)).children(current.offsetLabel),
					),
					p.description === undefined ? null : h.p.attrs(sx(styles.description)).children(p.description),
					combobox.positioner(h.div.attrs(sx(styles.positioner))).children(
						combobox.popup(h.div.attrs({ "aria-label": p.label, "data-instant": model.instant ? "" : undefined, ...sx(motionStyles.popup, styles.popup) })).children(
							combobox.input(h.input.attrs({ placeholder: t(h, "timeZonePicker.cityZoneOrOffset"), "aria-label": t(h, "timeZonePicker.findALabel", { label: p.label.toLowerCase() }), autocomplete: "off", spellcheck: "false", ...sx(styles.search) })),
							combobox.empty(h.div.attrs(sx(styles.empty))).children(t(h, "timeZonePicker.noTimeZoneMatches", { query: model.query.trim() })),
							combobox.list(h.div.attrs(sx(styles.list))).children(
								combobox.groups.map((group) =>
									combobox.group({ element: h.div.key(group.key ?? "all"), group: group.key ?? "all" }).children(
										combobox.groupLabel({ element: h.div.attrs(sx(styles.groupLabel)), group: group.key ?? "all" }).children(group.key === "local" ? t(h, "timeZonePicker.yourTimeZone") : t(h, "timeZonePicker.allTimeZones")),
										group.items.map((entry) => {
											const o = byZone.get(entry.value) ?? describeZone(entry.value, momentOf(p.now), p.locale)
											return combobox.item({ element: h.div.attrs(sx(styles.item)), value: entry.value }).children(
												h.span.attrs(sx(styles.city)).children(o.region === "" ? o.city : `${o.city}, ${o.region}`),
												h.span.attrs(sx(styles.itemOffset)).children(`${o.offsetLabel}${o.abbreviation.startsWith("GMT") || o.abbreviation === "UTC" ? "" : ` · ${o.abbreviation}`}`),
												h.span.attrs(sx(styles.name)).children(o.name),
											)
										}),
									),
								),
							),
						),
					),
				),
		})
	},
})
