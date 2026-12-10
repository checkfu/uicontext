import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Menu } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { capabilityLabel, ChatModel, costTier, formatTokens, type ModelCapability, priceText } from "../domain/Chat.ts"
import { motionStyles } from "../Motion.ts"
import { sx, visuallyHidden } from "../Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight, state } from "../tokens.stylex.ts"
import { iconStroke } from "../IconStroke.ts"
import { only } from "../Emit.ts"
import { labels, localeSource } from "../Locale.ts"
import { modelPickerLabels } from "../locale/en/modelPicker.ts"

const { t } = labels(modelPickerLabels)

// Model Picker: which model answers. A button with the model's name opens a list you type to search,
// grouped by family, where each model shows what it's good at (vision, reasoning, fast), how much it
// can read at once and a cost hint. The arrow keys move, Enter picks, Escape closes. The conversation
// owns its model: pass `value`, store what `RequestedChange` asks for. `defaultModel` marks the one new chats
// start with, and the last row offers to make the current model that default (`RequestedDefault`).
//
//   ModelPicker(h, { props: { models, value: chat.model, defaultModel: settings.model },
//     onEmit: { RequestedChange: ({ model }) => Msg.PickedModel({ model }), RequestedDefault: ({ model }) => Msg.SavedDefault({ model }) } })

const DEFAULT_ITEM = "__default"

export const ModelPickerProps = /* @__PURE__ */ Schema.Struct({
	models: Schema.Array(ChatModel),
	/** the conversation's model */
	value: Schema.String,
	/** the model new chats start with; marked in the list */
	defaultModel: Schema.optional(Schema.String),
	/** what it picks, for screen readers and agents: "Model" by default */
	label: Schema.optional(Schema.String),
	/** this picker's id for agents, unique on the page */
	agentId: Schema.optional(Schema.String),
	disabled: Schema.optional(Schema.Boolean),
	/** which edge of the button the list lines up with: "start" by default */
	align: Schema.optional(Schema.Literals(["start", "end"])),
	/** open upward, as from a composer at the bottom of the screen */
	side: Schema.optional(Schema.Literals(["top", "bottom"])),
})
export type ModelPickerProps = typeof ModelPickerProps.Type

const ModelPickerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedOpenMenu: {},
	RequestedCloseMenu: {},
	UpdatedQuery: { query: Schema.String },
	HighlightedModel: { value: Schema.NullOr(Schema.String) },
	PickedModel: { value: Schema.String },
})

export const ModelPickerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person picked a model for this conversation */
	RequestedChange: { model: Schema.String },
	/** make `model` the one new chats start with */
	RequestedDefault: { model: Schema.String },
})

const ModelPickerModel = /* @__PURE__ */ Schema.Struct({ open: Schema.Boolean, query: Schema.String, highlighted: Schema.NullOr(Schema.String) })
type ModelPickerModel = typeof ModelPickerModel.Type

const ModelPickerAgent = Agent.contract({
	component: "ModelPicker",
	message: ModelPickerMessage,
	id: (props: ModelPickerProps) => props.agentId ?? `model-picker:${props.label ?? "Model"}`,
	label: (_model: ModelPickerModel, props) => props.label ?? "Model",
	snapshot: {
		schema: Schema.Struct({ value: Schema.String, name: Schema.NullOr(Schema.String), defaultModel: Schema.NullOr(Schema.String) }),
		from: (_model, props) => ({
			value: props.value,
			name: props.models.find((m) => m.id === props.value)?.name ?? null,
			defaultModel: props.defaultModel ?? null,
		}),
	},
	choices: (_model, props) => props.models.filter((m) => m.unavailable === undefined).map((m) => ({ value: m.id, label: m.name })),
	actions: {
		PickedModel: {
			description: "Answer with another model, by its id (see the choices)",
			enabled: (_model, props) => props.disabled !== true,
			check: (_model, props, m: { readonly value: string }) => {
				const found = props.models.find((model) => model.id === m.value)
				return found === undefined ? `${m.value} isn't one of the models.` : found.unavailable
			},
			settled: (_model, props, m: { readonly value: string }) => props.value === m.value,
		},
	},
})

const styles = stylex.create({
	trigger: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minWidth: 0,
		maxWidth: "100%",
		height: density.control,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":is([aria-expanded=true])": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		fontWeight: weight.medium,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	disabled: { opacity: state.disabled, cursor: "not-allowed" },
	// the name keeps its width; a crowded toolbar wraps instead, and only a name wider than the row ends in an ellipsis
	wrap: { display: "flex", flexShrink: 0, maxWidth: "100%" },
	triggerName: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	chevron: { flexShrink: 0, width: 12, height: 12, color: color.muted },
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", outline: "none" },
	popup: {
		boxSizing: "border-box",
		width: "min(22rem, calc(100vw - 16px))",
		overflow: "hidden",
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		outline: "none",
	},
	input: {
		boxSizing: "border-box",
		width: "100%",
		height: `calc(${density.control} + 8px)`,
		paddingInline: space.lg,
		borderWidth: 0,
		borderBottomWidth: stroke.control,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		// 16px on touch screens, so a phone doesn't zoom into the field
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: "none",
		"::placeholder": { color: color.faint },
	},
	list: { maxHeight: "min(26rem, 60dvh)", overflowY: "auto", overscrollBehavior: "contain", padding: space.xs },
	group: { display: "flex", flexDirection: "column", gap: 1, ":not(:first-child)": { marginBlockStart: space.xs } },
	groupLabel: { paddingInline: space.md, paddingBlock: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	item: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) auto 16px",
		alignItems: "center",
		columnGap: space.md,
		minHeight: { default: `calc(${density.control} + 12px)`, "@media (pointer: coarse)": 52 },
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		cursor: "default",
		outline: "none",
	},
	highlighted: { backgroundColor: color.hover },
	unavailable: { opacity: 0.55 },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	nameRow: { display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: space.sm, rowGap: space.xxs, minWidth: 0 },
	name: { fontSize: font.base, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	description: { color: color.muted, fontSize: font.xs, lineHeight: leading.label, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	badges: { display: "flex", flexWrap: "wrap", gap: 3 },
	badge: {
		display: "inline-flex",
		alignItems: "center",
		height: 16,
		paddingInline: 5,
		borderRadius: corner.tag,
		backgroundColor: color.selected,
		color: color.muted,
		fontSize: font.xxs,
		fontWeight: weight.medium,
		letterSpacing: tracking.label,
		whiteSpace: "nowrap",
	},
	tag: { boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}`, backgroundColor: "transparent" },
	facts: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: space.xxs, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	cost: { letterSpacing: tracking.caps },
	costOff: { opacity: 0.35 },
	check: { width: 14, height: 14, color: color.fg },
	action: {
		display: "flex",
		alignItems: "center",
		minHeight: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderRadius: corner.control,
		color: color.muted,
		fontSize: font.sm,
		cursor: "default",
		outline: "none",
	},
	separator: { height: 1, marginBlock: space.xs, marginInline: `calc(-1 * ${space.xs})`, backgroundColor: color.line },
	empty: { paddingInline: space.md, paddingBlock: space.lg, color: color.faint, fontSize: font.sm },
})

/** What the filter matches a model by: its name, family, description and what it can do. */
const searchText = (model: ChatModel) =>
	[model.name, model.group, model.description ?? "", ...model.capabilities.map((c) => capabilityLabel[c])].join(" ")

/** The models' families, in the order their first model appears. */
export const groupModels = (models: ReadonlyArray<ChatModel>): ReadonlyArray<{ readonly group: string; readonly models: ReadonlyArray<ChatModel> }> => {
	const groups = new Map<string, Array<ChatModel>>()
	for (const model of models) groups.set(model.group, [...(groups.get(model.group) ?? []), model])
	return [...groups].map(([group, list]) => ({ group, models: list }))
}

/** "Vision, reasoning. 200K context. Costs $$ of $$$." — a row read whole by a screen reader. */
const spoken = (model: ChatModel, isDefault: boolean) => {
	const tier = costTier(model)
	return [
		model.capabilities.length === 0 ? undefined : model.capabilities.map((c: ModelCapability) => capabilityLabel[c]).join(", "),
		`${formatTokens(model.context)} tokens of context`,
		tier === undefined ? undefined : priceText(model),
		isDefault ? "Default for new chats" : undefined,
		model.unavailable,
	].filter((part) => part !== undefined).join(". ")
}

const Chevron = <M>(h: Html.H<M>, up: boolean) =>
	h.svg.attrs({ viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true", ...sx(styles.chevron) }).children(
		h.path.attrs({ d: up ? "M3 7.5 6 4.5l3 3" : "M3 4.5l3 3 3-3", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
	)

export const ModelPicker = /* @__PURE__ */ Html.component({
	name: "ModelPicker",
	props: ModelPickerProps,
	model: ModelPickerModel,
	message: ModelPickerMessage,
	events: ModelPickerEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, open: false, query: "", highlighted: null }),
}).make({
	init: () => ({ open: false, query: "", highlighted: null }),
	subscriptions: ($) => [ModelPickerAgent($)],
	update: {
		RequestedOpenMenu: ($) => ($.props.disabled === true ? $.model : $.evolve({ open: true, highlighted: $.props.value })),
		RequestedCloseMenu: ($) => $.evolve({ open: false, query: "", highlighted: null }),
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		HighlightedModel: ($, { value }) => $.evolve({ highlighted: value }),
		PickedModel: ($, { value }) => {
			if ($.props.disabled === true) return $.model
			if (value === DEFAULT_ITEM) return $.emit(ModelPickerEvents.RequestedDefault({ model: $.props.value }))
			const model = $.props.models.find((m) => m.id === value)
			if (model === undefined || model.unavailable !== undefined || value === $.props.value) return $.model
			return $.emit(ModelPickerEvents.RequestedChange({ model: value }))
		},
	},
	view: (h, model) => {
		const { models, value, defaultModel, disabled } = h.props
		const label = h.props.label ?? "Model"
		const current = models.find((m) => m.id === value)
		const groups = groupModels(models)
		const offerDefault = defaultModel !== undefined && current !== undefined && defaultModel !== value && current.unavailable === undefined
		const up = h.props.side === "top"
		const items = [
			...models.map((m) => ({ value: m.id, label: searchText(m), checked: m.id === value, disabled: m.unavailable !== undefined })),
			...(offerDefault ? [{ value: DEFAULT_ITEM, label: t(h, "modelPicker.useNameForNew", { name: current.name }) }] : []),
		]
		return Menu(h, {
			props: {
				open: model.open,
				query: model.query,
				autoHighlight: model.query.trim() !== "",
				items,
				side: up ? "top" : "bottom",
				align: h.props.align ?? "start",
				sideOffset: 6,
			},
			onEmit: only({
				RequestedOpen: () => ModelPickerMessage.RequestedOpenMenu(),
				RequestedClose: () => ModelPickerMessage.RequestedCloseMenu(),
				RequestedQuery: ({ query }) => ModelPickerMessage.UpdatedQuery({ query }),
				Picked: ({ value: picked }) => ModelPickerMessage.PickedModel({ value: picked }),
				Highlighted: ({ value: highlighted }) => ModelPickerMessage.HighlightedModel({ value: highlighted }),
			}),
			view: (menu) =>
				h.div.attrs(sx(styles.wrap)).children(
					menu
						.trigger({ element: h.button })
						.attrs({
							"aria-label": `${label}: ${(current?.name ?? t(h, "modelPicker.none"))}`,
							"aria-disabled": disabled === true ? "true" : undefined,
							...sx(styles.trigger, disabled && styles.disabled),
						})
						.children(h.span.attrs(sx(styles.triggerName)).children(current?.name ?? t(h, "modelPicker.pickAModel")), Chevron(h, up)),
					menu.positioner(h.div).attrs(sx(styles.positioner)).children(
						menu.popup(h.div).attrs(sx(motionStyles.popup, styles.popup)).children(
							menu.input(h.input).attrs({ placeholder: t(h, "modelPicker.searchModels"), "aria-label": t(h, "modelPicker.searchModels"), ...sx(styles.input) }),
							menu.list(h.div).attrs(sx(styles.list)).children(
								...groups.map(({ group, models: list }) =>
									menu.group({ element: h.div, group }).key(`group:${group}`).attrs(sx(styles.group)).children(
										menu.groupLabel({ element: h.div, group }).attrs(sx(styles.groupLabel)).children(group),
										...list.map((m) => {
											const tier = costTier(m)
											const isDefault = m.id === defaultModel
											return menu
												.item({ element: h.div, value: m.id })
												.attrs({
													title: m.unavailable,
													...sx(styles.item, model.highlighted === m.id && styles.highlighted, m.unavailable !== undefined && styles.unavailable),
												})
												.children(
													h.span.attrs(sx(styles.text)).children(
														h.span.attrs(sx(styles.nameRow)).children(
															h.span.attrs(sx(styles.name)).children(m.name),
															h.span.attrs({ "aria-hidden": "true", ...sx(styles.badges) }).children(
																...m.capabilities.map((c) => h.span.key(c).attrs(sx(styles.badge)).children(capabilityLabel[c])),
																isDefault && h.span.key("default").attrs(sx(styles.badge, styles.tag)).children(t(h, "modelPicker.default")),
															),
														),
														(m.unavailable ?? m.description) !== undefined &&
															h.span.attrs({ "aria-hidden": "true", ...sx(styles.description) }).children(m.unavailable ?? m.description ?? ""),
													),
													h.span.attrs({ "aria-hidden": "true", ...sx(styles.facts) }).children(
														h.span.children(formatTokens(m.context)),
														tier !== undefined && h.span.attrs({ title: priceText(m), ...sx(styles.cost) }).children(
															"$".repeat(tier),
															h.span.attrs(sx(styles.costOff)).children("$".repeat(3 - tier)),
														),
													),
													m.id === value
														? h.svg.attrs({ viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.check) }).children(
															h.path.attrs({ d: "M3.5 8.5l3 3 6-7", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w160) }),
														)
														: h.span,
													h.span.attrs(sx(visuallyHidden)).children(`. ${spoken(m, isDefault)}`),
												)
										}),
									),
								),
								offerDefault && model.query.trim() === "" && h.div.key("sep").attrs({ role: "separator", ...sx(styles.separator) }),
								offerDefault && menu.item({ element: h.div, value: DEFAULT_ITEM }).attrs(sx(styles.action, model.highlighted === DEFAULT_ITEM && styles.highlighted))
									.children(t(h, "modelPicker.useNameForNew", { name: current.name })),
								menu.empty(h.div)?.attrs(sx(styles.empty)).children(t(h, "modelPicker.noModelMatchesQuery", { query: model.query.trim() })),
							),
						),
					),
				),
		})
	},
})
