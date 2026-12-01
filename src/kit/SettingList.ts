import * as Agent from "../agent/Agent.ts"
import { field } from "../Controls.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"

// SettingList: settings as rows, each its label, what it does, and its control on the right: a native
// checkbox with role=switch for on/off (saying what stops when it is off), or a native select for a choice.
// Controlled: a change asks (`RequestedSwitch`, `RequestedChoice`), and the value comes back through props. A
// row can be read-only with the reason ("Only the Owner can change this"), pending, or show a refusal under it.

export const SettingItem = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** what it does */
	description: Schema.optional(Schema.String),
	/** what stops when it is off, said under the description */
	whenOff: Schema.optional(Schema.String),
	/** an on/off row */
	on: Schema.optional(Schema.Boolean),
	/** a choice row: its options and the chosen value */
	options: Schema.optional(Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String }))),
	value: Schema.optional(Schema.String),
	/** why it can't change here; absent when it can */
	readOnly: Schema.optional(Schema.String),
	pending: Schema.optional(Schema.Boolean),
	error: Schema.optional(Schema.String),
})
export type SettingItem = typeof SettingItem.Type

export const SettingListProps = Schema.Struct({
	/** the list's accessible name: "Organization switches" */
	label: Schema.String,
	agentId: Schema.optional(Schema.String),
	items: Schema.Array(SettingItem),
	/** why nothing in the list can change here, said once above it: "Only the Owner can change these." */
	readOnly: Schema.optional(Schema.String),
})
export type SettingListProps = typeof SettingListProps.Type

export const SettingListMessage = UiSchema.TaggedEnum({
	Toggled: { id: Schema.String, on: Schema.Boolean },
	Chose: { id: Schema.String, value: Schema.String },
})
export const SettingListEvents = UiSchema.TaggedEnum({
	RequestedSwitch: { id: Schema.String, on: Schema.Boolean },
	RequestedChoice: { id: Schema.String, value: Schema.String },
})

const valueOf = (item: SettingItem): string =>
	item.options === undefined ? (item.on === true ? "on" : "off") : (item.value ?? "")

const editable = (props: SettingListProps, item: SettingItem | undefined) =>
	props.readOnly === undefined && item !== undefined && item.readOnly === undefined && item.pending !== true

const targetOf = (props: SettingListProps, id: string) => {
	const item = props.items.find((i) => i.id === id)
	return item === undefined ? null : { id: item.id, value: valueOf(item) }
}

const problem = (props: SettingListProps, id: string, kind: "switch" | "choice", value: string | undefined) => {
	const item = props.items.find((i) => i.id === id)
	if (item === undefined) {
		return `There's no setting ${id}.`
	}
	if ((item.options === undefined) !== (kind === "switch")) {
		return kind === "switch" ? `${item.label} is a choice: use Chose.` : `${item.label} is on or off: use Toggled.`
	}
	if (value !== undefined && item.options?.some((o) => o.value === value) !== true) {
		return `${item.label} has no option ${value}.`
	}
	return props.readOnly ?? item.readOnly
}

const settledAt = (props: SettingListProps, id: string, value: string) => {
	const item = props.items.find((i) => i.id === id)
	return item === undefined || (valueOf(item) === value && item.pending !== true) || item.error !== undefined
}

/** Agents read each row and can change one; it's consequential and names the row's current value. */
const SettingListAgent = Agent.contract({
	component: "SettingList",
	message: SettingListMessage,
	id: (props: SettingListProps) => props.agentId ?? `settings:${props.label}`,
	label: (_model: null, props) => props.label,
	snapshot: {
		schema: Schema.Array(
			Schema.Struct({
				id: Schema.String,
				label: Schema.String,
				value: Schema.String,
				options: Schema.NullOr(Schema.Array(Schema.String)),
				readOnly: Schema.NullOr(Schema.String),
			}),
		),
		from: (_model, props) =>
			props.items.map((i) => ({
				id: i.id,
				label: i.label,
				value: valueOf(i),
				options: i.options?.map((o) => o.value) ?? null,
				readOnly: props.readOnly ?? i.readOnly ?? null,
			})),
	},
	choices: (_model, props) => props.items.map((i) => ({ value: i.id, label: i.label })),
	actions: {
		Toggled: {
			description: "Turn an on/off row on or off, by id. Target: { id, value } as the snapshot shows it now.",
			consequential: true,
			targetOf: (_model, props, message: { readonly id: string }) => targetOf(props, message.id),
			check: (_model, props, message: { readonly id: string }) => problem(props, message.id, "switch", undefined),
			settled: (_model, props, message: { readonly id: string; readonly on: boolean }) =>
				settledAt(props, message.id, message.on ? "on" : "off"),
		},
		Chose: {
			description: "Choose a value on a choice row, by id (values in the snapshot's options). Target: { id, value }.",
			consequential: true,
			targetOf: (_model, props, message: { readonly id: string }) => targetOf(props, message.id),
			check: (_model, props, message: { readonly id: string; readonly value: string }) =>
				problem(props, message.id, "choice", message.value),
			settled: (_model, props, message: { readonly id: string; readonly value: string }) =>
				settledAt(props, message.id, message.value),
		},
	},
})

const styles = stylex.create({
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.xl,
		paddingBlock: space.lg,
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	label: { fontSize: font.sm, fontWeight: 500, color: color.fg, cursor: "pointer" },
	labelOff: { cursor: "default" },
	description: { margin: 0, fontSize: font.sm, lineHeight: 1.5, color: color.muted },
	whenOff: { margin: 0, fontSize: font.sm, lineHeight: 1.5, color: color.faint },
	readOnly: { margin: 0, fontSize: font.sm, color: color.faint },
	listNote: {
		margin: 0,
		paddingBlock: space.md,
		fontSize: font.sm,
		color: color.faint,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	select: { flexShrink: 0, minWidth: 200, height: 32, borderRadius: radius.md },
	toggle: {
		appearance: "none",
		position: "relative",
		flexShrink: 0,
		width: 32,
		height: 18,
		marginBlock: space.xxs,
		marginInline: 0,
		borderRadius: radius.full,
		backgroundColor: { default: color.lineStrong, ":checked": color.accent },
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": 0.55 },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		"::before": {
			content: '""',
			position: "absolute",
			top: 2,
			left: 2,
			width: 14,
			height: 14,
			borderRadius: radius.full,
			backgroundColor: color.panel,
			boxShadow: shadow.sm,
			transitionProperty: "translate",
			transitionDuration: motion.fast,
		},
		":checked::before": { translate: "14px 0" },
	},
})

/** Settings as rows: on/off switches that say what stops when off, and choices as a native select. */
export const SettingList = Html.component({
	name: "SettingList",
	props: SettingListProps,
	model: Schema.Null,
	message: SettingListMessage,
	events: SettingListEvents,
}).make({
	init: () => null,
	subscriptions: ($) => [SettingListAgent($)],
	update: {
		Toggled: ($, { id, on }) => {
			const item = $.props.items.find((i) => i.id === id)
			return item !== undefined && editable($.props, item) && item.options === undefined && item.on !== on
				? $.emit(SettingListEvents.RequestedSwitch({ id, on }))
				: $.model
		},
		Chose: ($, { id, value }) => {
			const item = $.props.items.find((i) => i.id === id)
			return item !== undefined &&
				editable($.props, item) &&
				item.options?.some((o) => o.value === value) === true &&
				item.value !== value
				? $.emit(SettingListEvents.RequestedChoice({ id, value }))
				: $.model
		},
	},
	view: (h) => {
		const base = (h.props.agentId ?? h.props.label).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		const note = `${base}-read-only`
		const list = h.ul
			.attrs({
				"aria-label": h.props.label,
				"aria-describedby": h.props.readOnly === undefined ? undefined : note,
				...sx(styles.list),
			})
			.children(
				...h.props.items.map((item) => {
					const id = `${base}-${item.id}`
					const off = !editable(h.props, item)
					const describedBy = [
						item.description !== undefined ? `${id}-d` : "",
						item.whenOff !== undefined ? `${id}-o` : "",
						item.readOnly !== undefined ? `${id}-r` : "",
					]
						.filter((s) => s !== "")
						.join(" ")
					const described = describedBy === "" ? undefined : describedBy
					const busy = item.pending === true ? "true" : undefined
					return h.li
						.key(item.id)
						.attrs(sx(styles.row))
						.children(
							h.div
								.attrs(sx(styles.text))
								.children(
									h.label.attrs({ for: id, ...sx(styles.label, off && styles.labelOff) }).children(item.label),
									item.description !== undefined &&
										h.p.attrs({ id: `${id}-d`, ...sx(styles.description) }).children(item.description),
									item.whenOff !== undefined &&
										h.p.attrs({ id: `${id}-o`, ...sx(styles.whenOff) }).children(item.whenOff),
									item.readOnly !== undefined &&
										h.p.attrs({ id: `${id}-r`, ...sx(styles.readOnly) }).children(item.readOnly),
									item.error !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(item.error),
								),
							item.options === undefined
								? h.input
										.attrs({
											id,
											type: "checkbox",
											role: "switch",
											"aria-describedby": described,
											"aria-busy": busy,
											...sx(styles.toggle),
										})
										.checked(item.on === true)
										.disabled(off)
										.on("change", ({ checked }) => SettingListMessage.Toggled({ id: item.id, on: checked }))
								: h.select
										.attrs({ id, "aria-describedby": described, "aria-busy": busy, ...sx(field.input, styles.select) })
										.disabled(off)
										.on("change", ({ value }) => SettingListMessage.Chose({ id: item.id, value }))
										.children(
											...item.options.map((o) =>
												h.option
													.key(o.value)
													.attrs({ value: o.value })
													.selected(o.value === item.value)
													.children(o.label),
											),
										),
						)
				}),
			)
		return h.div.children(
			h.props.readOnly !== undefined && h.p.attrs({ id: note, ...sx(styles.listNote) }).children(h.props.readOnly),
			list,
		)
	},
})
