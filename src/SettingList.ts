import * as Agent from "./agent/Agent.ts"
import { pendingOf, refusalOf } from "./domain/Outcome.ts"
import { field } from "./FormControls.ts"
import {
	editable,
	problem,
	settledAt,
	SettingListCoreMessage,
	SettingListLogic,
	SettingListMessage,
	type SettingListModel,
	type SettingListProps,
	targetOf,
	valueOf,
} from "./SettingList.core.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, weight, state } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"

export { SettingItem, SettingListEvents, SettingListMessage, SettingListProps } from "./SettingList.core.ts"

// SettingList: settings as rows, each its label, what it does, and its control on the right: a native
// checkbox with role=switch for on/off (saying what stops when it is off), or a native select for a choice.
// Controlled: a change asks (`RequestedSwitch`, `RequestedChoice`), and the value comes back through props. A
// row can be read-only with the reason ("Only the Owner can change this"), pending, or show a refusal under it.
// The rules live in SettingList.core.ts, shared with the phone's view.

/** Agents read each row and can change one; it's consequential and names the row's current value. */
const SettingListAgent = Agent.contract({
	component: "SettingList",
	message: SettingListMessage,
	id: (props: SettingListProps) => props.agentId ?? `settings:${props.label}`,
	label: (_model: SettingListModel, props) => props.label,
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
		Picked: {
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
		flexWrap: "wrap",
		alignItems: "flex-start",
		gap: space.xl,
		rowGap: space.sm,
		paddingBlock: space.lg,
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	// room for the label and description before a choice wraps under them
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, flexBasis: 0, minWidth: 180 },
	label: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg, cursor: "pointer" },
	labelOff: { cursor: "default" },
	// a row that opens its own page: the whole row is the button
	openItem: { borderTopWidth: { default: 1, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	opens: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		inlineSize: "100%",
		margin: 0,
		paddingBlock: space.lg,
		paddingInline: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: "inherit",
		font: "inherit",
		textAlign: "start",
		cursor: "pointer",
	},
	summary: { display: "inline-flex", alignItems: "center", gap: space.sm, minWidth: 0, maxInlineSize: "45%", color: color.muted, fontSize: font.sm },
	summaryText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	dot: { flexShrink: 0, inlineSize: 8, blockSize: 8, borderRadius: corner.pill },
	dot_on: { backgroundColor: color.success },
	dot_off: { backgroundColor: color.lineStrong },
	dot_attention: { backgroundColor: color.caution },
	chevron: {
		flexShrink: 0,
		color: { default: color.faint, ":is(button:hover > *)": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontSize: font.lg,
		lineHeight: leading.solid,
	},
	description: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	whenOff: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.faint },
	readOnly: { margin: 0, fontSize: font.sm, color: color.faint },
	listNote: {
		margin: 0,
		paddingBlock: space.md,
		fontSize: font.sm,
		color: color.faint,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	// as wide as its longest choice, never the row
	select: { flexShrink: 0, width: "auto", maxWidth: "100%", minWidth: 200, height: density.control, borderRadius: corner.control },
	toggle: {
		appearance: "none",
		position: "relative",
		flexShrink: 0,
		width: 32,
		height: 18,
		// a finger gets 44px around it
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		marginBlock: space.xxs,
		marginInline: 0,
		borderRadius: corner.pill,
		// off: a hairline at control contrast around a quiet fill, as the Switch primitive; on: the accent
		backgroundColor: { default: color.selected, ":checked": color.accent },
		boxShadow: { default: `inset 0 0 0 ${stroke.hairline} ${color.controlLine}`, ":checked": `inset 0 0 0 ${stroke.hairline} ${color.accent}` },
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": state.disabled },
		transitionProperty: "background-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		"--thumb-to": { default: "14px", ":dir(rtl)": "-14px" },
		"::before": {
			content: '""',
			position: "absolute",
			top: 2,
			insetInlineStart: 2,
			width: 14,
			height: 14,
			borderRadius: corner.pill,
			backgroundColor: color.muted,
			boxShadow: elevation.control,
			transitionProperty: "translate, background-color",
			transitionDuration: `${motion.move}, ${motion.fast}`,
			transitionTimingFunction: `${motion.easeInOut}, ${motion.ease}`,
		},
		":checked::before": { translate: "var(--thumb-to) 0", backgroundColor: color.accentFg },
	},
})

/** Settings as rows: on/off switches that say what stops when off, and choices as a native select. */
export const SettingList = /* @__PURE__ */ Html.component(SettingListLogic).make({
	subscriptions: ($) => [SettingListAgent($)],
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
					const busy = pendingOf(item.outcome) !== null ? "true" : undefined
					const refusal = refusalOf(item.outcome)
					// a row that opens its own page is one button: dot, label, summary and ›
					if (item.opens === true) {
						return h.li.key(item.id).attrs(sx(styles.openItem)).children(
							h.button
								.attrs({ type: "button", id, "aria-describedby": described, ...sx(styles.opens) })
								.on("click", SettingListCoreMessage.PressedOpen({ id: item.id }))
								.children(
									h.span
										.attrs(sx(styles.text))
										.children(
											h.span.attrs(sx(styles.label)).children(item.label),
											item.description !== undefined && h.span.attrs({ id: `${id}-d`, ...sx(styles.description) }).children(item.description),
											item.readOnly !== undefined && h.span.attrs({ id: `${id}-r`, ...sx(styles.readOnly) }).children(item.readOnly),
										),
									h.span.attrs(sx(styles.summary)).children(
										item.status !== undefined &&
											h.span.attrs({ "aria-hidden": "true", "data-status": item.status, ...sx(styles.dot, styles[`dot_${item.status}`]) }),
										item.summary !== undefined && h.span.attrs(sx(styles.summaryText)).children(item.summary),
									),
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron) }).children("›"),
								),
						)
					}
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
									refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusal),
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
										.on("change", ({ checked }) => SettingListCoreMessage.Toggled({ id: item.id, on: checked }))
								: h.select
										.attrs({ id, "aria-describedby": described, "aria-busy": busy, ...sx(field.input, styles.select) })
										.disabled(off)
										.on("change", ({ value }) => SettingListCoreMessage.Picked({ id: item.id, value }))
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
