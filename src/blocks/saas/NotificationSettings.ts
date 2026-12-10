import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Checkbox } from "../../Checkbox.ts"
import { FormField, Select } from "../../FormControls.ts"
import { SettingsBody, SettingsSection, sectionLevel } from "../../Settings.ts"
import { sx } from "../../Sx.ts"
import { color, font, leading, space, stroke, tracking, weight } from "../../tokens.stylex.ts"
import { FormAlert } from "./AuthFrame.ts"
import { localeSource } from "../../Locale.ts"

// Notification preferences as a matrix: what happens down the side, where it reaches you across the
// top (in the app, by email, on your phone). Each box applies at once. A column's head box turns the
// whole channel on or off, and shows mixed when only some are on. A box the app requires (billing
// emails to owners) shows its value, stays put, and says why. Below, how often email arrives. On a
// phone each row stacks: what it is, then its channels side by side, each named beside its box.

export const NotificationChannel = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String })
export const NotificationEvent = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	description: Schema.optional(Schema.String),
	/** channels the person can't change here, with the reason shown under the row */
	locked: Schema.optional(Schema.Struct({ channels: Schema.Array(Schema.String), reason: Schema.String })),
})
export const NotificationGroup = /* @__PURE__ */ Schema.Struct({ title: Schema.String, events: Schema.Array(NotificationEvent) })

export const NotificationSettingsProps = /* @__PURE__ */ Schema.Struct({
	/** 2 when the block is part of a page with its own `h1`, such as one Settings page holding several */
	headingLevel: Schema.optional(Schema.Literals([1, 2])),
	channels: Schema.Array(NotificationChannel),
	groups: Schema.Array(NotificationGroup),
	/** which channels are on, as `event:channel` keys */
	on: Schema.Array(Schema.String),
	digest: Schema.String,
	digestOptions: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
	/** why the last change didn't apply */
	error: Schema.optional(Schema.NullOr(Schema.String)),
})
export type NotificationSettingsProps = typeof NotificationSettingsProps.Type

export const NotificationSettingsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledCell: { event: Schema.String, channel: Schema.String, on: Schema.Boolean },
	ToggledColumn: { channel: Schema.String, on: Schema.Boolean },
	PickedDigest: { digest: Schema.String },
})

export const NotificationSettingsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** turn these `event:channel` pairs on or off */
	RequestedChange: { keys: Schema.Array(Schema.String), on: Schema.Boolean },
	RequestedDigest: { digest: Schema.String },
})

const cellKey = (event: string, channel: string) => `${event}:${channel}`
const lockedOf = (event: typeof NotificationEvent.Type, channel: string) => event.locked?.channels.includes(channel) === true

// below 560px of the section's width the table's parts lay out as rows of boxes instead of a grid
const wide = "@container (min-width: 560px)"

const styles = stylex.create({
	table: { display: { default: "block", [wide]: "table" }, inlineSize: "100%", borderCollapse: "collapse", fontSize: font.sm },
	part: { display: { default: "block", [wide]: "table-row-group" } },
	headPart: { display: { default: "block", [wide]: "table-header-group" } },
	row: {
		display: { default: "flex", [wide]: "table-row" },
		flexWrap: "wrap",
		columnGap: space.lg,
		paddingBlockEnd: { default: space.md, [wide]: 0 },
	},
	head: {
		flexGrow: 1,
		flexBasis: 0,
		paddingBlock: space.md,
		paddingInline: { default: 0, [wide]: space.md },
		textAlign: { default: "start", [wide]: "center" },
		fontWeight: weight.medium,
		color: color.muted,
		width: { default: "auto", [wide]: 96 },
		verticalAlign: "bottom",
	},
	headInner: {
		display: { default: "flex", [wide]: "grid" },
		flexDirection: "row-reverse",
		justifyContent: "flex-end",
		alignItems: "center",
		justifyItems: "center",
		gap: space.sm,
	},
	group: {
		paddingTop: space.xl,
		paddingBottom: space.sm,
		textAlign: "start",
		fontSize: font.xs,
		fontWeight: weight.semibold,
		letterSpacing: tracking.caps,
		textTransform: "uppercase",
		color: color.muted,
	},
	full: { flexBasis: "100%" },
	groupRow: { display: { default: "block", [wide]: "table-row" } },
	groupCell: { display: { default: "block", [wide]: "table-cell" } },
	rowHead: {
		flexBasis: "100%",
		textAlign: "start",
		fontWeight: weight.regular,
		paddingBlock: space.md,
		paddingInlineEnd: space.md,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	label: { display: "block", fontWeight: weight.medium, color: color.fg, fontSize: font.base },
	description: { display: "block", color: color.muted, marginTop: 2, lineHeight: leading.body },
	reason: { display: "block", color: color.muted, marginTop: space.xs, fontStyle: "italic" },
	cell: {
		flexGrow: 1,
		flexBasis: 0,
		textAlign: { default: "start", [wide]: "center" },
		borderTopWidth: { default: 0, [wide]: stroke.hairline },
		borderTopStyle: "solid",
		borderTopColor: color.line,
		verticalAlign: "middle",
	},
	// on a phone each box is named beside it, and the name is part of what a finger can press
	cellLabel: { display: "inline-flex", alignItems: "center", gap: space.sm, minBlockSize: { default: 32, [wide]: 0 }, color: color.muted, cursor: "pointer" },
	cellName: { display: { default: "inline", [wide]: "none" } },
	digest: { paddingBlock: space.xl, maxWidth: 360 },
	// the box is 16px; a finger gets the cell around it
	hit: { position: "relative", "::after": { content: '""', position: "absolute", inset: -12 } },
})

export const NotificationSettings = /* @__PURE__ */ Html.component({
	name: "NotificationSettings",
	props: NotificationSettingsProps,
	model: Schema.Null,
	message: NotificationSettingsMessage,
	events: NotificationSettingsEvents,
	reads: { locale: localeSource },
}).make({
	init: () => null,
	update: {
		ToggledCell: ($, { event, channel, on }) => $.emit(NotificationSettingsEvents.RequestedChange({ keys: [cellKey(event, channel)], on })),
		ToggledColumn: ($, { channel, on }) => {
			const keys = $.props.groups.flatMap((g) => g.events.filter((e) => !lockedOf(e, channel)).map((e) => cellKey(e.id, channel)))
			return $.emit(NotificationSettingsEvents.RequestedChange({ keys, on }))
		},
		PickedDigest: ($, { digest }) => $.emit(NotificationSettingsEvents.RequestedDigest({ digest })),
	},
	view: (h) => {
		const props = h.props
		const on = new Set(props.on)
		const events = props.groups.flatMap((g) => g.events)
		const emailOn = events.some((e) => on.has(cellKey(e.id, "email")))
		return SettingsBody(h, {
				headingLevel: props.headingLevel ?? 1,
			title: "Notifications",
			lead: "Choose what reaches you, and where.",
			children: [
				props.error != null && FormAlert(h, { tone: "danger", text: props.error }),
				SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
					title: "What you hear about",
					card: "plain",
					children: [h.table.attrs(sx(styles.table)).children(
						h.thead.attrs(sx(styles.headPart)).children(
							h.tr.attrs(sx(styles.row)).children(
								h.th.attrs({ scope: "col", ...sx(styles.group, styles.full) }).children("Activity"),
								props.channels.map((channel) => {
									const changeable = events.filter((e) => !lockedOf(e, channel.id))
									const count = changeable.filter((e) => on.has(cellKey(e.id, channel.id))).length
									const all = changeable.length > 0 && count === changeable.length
									return h.th.key(channel.id).attrs({ scope: "col", ...sx(styles.head) }).children(
										h.div.attrs(sx(styles.headInner)).children(
											h.span.attrs({ id: `notify-col-${channel.id}` }).children(channel.label),
											Checkbox(h, {
												key: `col-${channel.id}`,
												checked: all,
												indeterminate: count > 0 && !all,
												ariaLabel: `All ${channel.label.toLowerCase()} notifications`,
												style: styles.hit,
												onToggle: (checked) => NotificationSettingsMessage.ToggledColumn({ channel: channel.id, on: checked }),
											}),
										),
									)
								}),
							),
						),
						props.groups.map((group) =>
							h.tbody.key(group.title).attrs(sx(styles.part)).children(
								h.tr.attrs(sx(styles.groupRow)).children(h.th.attrs({ scope: "colgroup", colspan: String(props.channels.length + 1), ...sx(styles.group, styles.groupCell) }).children(group.title)),
								group.events.map((event) =>
									h.tr.key(event.id).attrs(sx(styles.row)).children(
										h.th.attrs({ scope: "row", ...sx(styles.rowHead) }).children(
											h.span.attrs({ id: `notify-${event.id}`, ...sx(styles.label) }).children(event.label),
											event.description !== undefined && h.span.attrs(sx(styles.description)).children(event.description),
											event.locked !== undefined && h.span.attrs(sx(styles.reason)).children(event.locked.reason),
										),
										props.channels.map((channel) => {
											const key = cellKey(event.id, channel.id)
											return h.td.key(channel.id).attrs(sx(styles.cell)).children(
												h.label.attrs(sx(styles.cellLabel)).children(
													Checkbox(h, {
														key,
														checked: on.has(key),
														readOnly: lockedOf(event, channel.id),
														ariaLabel: `${event.label}: ${channel.label}`,
														style: styles.hit,
														onToggle: (checked) => NotificationSettingsMessage.ToggledCell({ event: event.id, channel: channel.id, on: checked }),
													}),
													h.span.attrs({ "aria-hidden": "true", ...sx(styles.cellName) }).children(channel.label),
												),
											)
										}),
									),
								),
							),
						),
					)],
				}),
				SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
					title: "Email digest",
					description: emailOn ? "Activity you missed, gathered in one email." : "Turn on an email notification above to get a digest.",
					children: [h.div.attrs(sx(styles.digest)).children(
						FormField(h, { id: "notify-digest", label: "Send a digest" }, (attrs) =>
							Select(h)
								.attrs({ ...attrs, name: "digest" })
								.disabled(!emailOn)
								.on("change", ({ value }) => NotificationSettingsMessage.PickedDigest({ digest: value }))
								.children(props.digestOptions.map((o) => h.option.key(o.value).attrs({ value: o.value, selected: o.value === props.digest ? "" : undefined }).children(o.label))),
						),
					)],
				}),
			],
		})
	},
})
