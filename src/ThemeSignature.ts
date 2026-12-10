import { Component, Mount, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Kbd } from "./Kbd.ts"
import { sx, liveRegion } from "./Sx.ts"
import { signatureRow } from "./themeSpec.stylex.ts"
import { SpecIcon, type SpecIcon as SpecIconName, typeStyle } from "./ThemeSpec.ts"
import { color, corner, density, elevation, family, motion, signal, space, stroke, state } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { themeSignatureLabels } from "./locale/en/themeSignature.ts"

const { t } = labels(themeSignatureLabels)

// ThemeSignature: the one piece of UI that shows a design language's personality, small but working,
// drawn only with the language's role tokens. Eight of them, one per language:
//
//   command-menu   a frosted command menu that filters and moves with the arrow keys
//   status-row     deployment rows with a status, a branch and a redeploy
//   balance-card   a big tabular balance, an amount field with a focus ring, a payout
//   slash-menu     a block menu opened by "/" in a page
//   chat-composer  a reply in serif prose and the composer under it
//   query-panel    a SQL query, Run, and its rows
//   launcher       a translucent launcher with results and keycaps
//   task-card      an agent's task waiting for approval
//
//   ThemeSignature(h, { key: "midnight", props: { signature: "command-menu" } })

export const Signature = /* @__PURE__ */ Schema.Literals(["command-menu", "status-row", "balance-card", "slash-menu", "chat-composer", "query-panel", "launcher", "task-card"])
export type Signature = typeof Signature.Type

const ThemeSignatureMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	PressedKey: { key: Schema.String },
	HoveredItem: { index: Schema.Number },
	ClickedItem: { index: Schema.Number },
	ClickedPrimary: {},
	UpdatedDraft: { draft: Schema.String },
})
type ThemeSignatureMessage = typeof ThemeSignatureMessage.Type
const M = ThemeSignatureMessage

const ThemeSignatureModel = /* @__PURE__ */ Schema.Struct({
	query: Schema.String,
	active: Schema.Number,
	/** the primary action happened: redeployed, paid out, sent, run or approved */
	done: Schema.Boolean,
	draft: Schema.String,
	/** what the composer sent, shown above it */
	sent: Schema.String,
	/** the row a click picked */
	picked: Schema.NullOr(Schema.Number),
})
type ThemeSignatureModel = typeof ThemeSignatureModel.Type

// ---- data ----------------------------------------------------------------------------------------

type Item = { readonly label: string; readonly hint: string; readonly icon: SpecIconName; readonly keys?: string }

const commands: ReadonlyArray<Item> = [
	{ label: "Create issue", hint: "Issues", icon: "inbox", keys: "c" },
	{ label: "Assign to…", hint: "Issues", icon: "home", keys: "a" },
	{ label: "Change status", hint: "Issues", icon: "sliders", keys: "s" },
	{ label: "Open cycle", hint: "Navigation", icon: "calendar", keys: "g+c" },
	{ label: "Search projects", hint: "Navigation", icon: "search", keys: "mod+p" },
]

const blocks: ReadonlyArray<Item> = [
	{ label: "Text", hint: "Plain writing", icon: "chat" },
	{ label: "Heading", hint: "A section title", icon: "home" },
	{ label: "To-do list", hint: "Track tasks", icon: "inbox" },
	{ label: "Table", hint: "Rows and columns", icon: "chart" },
	{ label: "Callout", hint: "Make it stand out", icon: "sliders" },
	{ label: "Page", hint: "Nest a page", icon: "folder" },
]

const results: ReadonlyArray<Item> = [
	{ label: "Search files", hint: "Command", icon: "search", keys: "enter" },
	{ label: "Calendar", hint: "Application", icon: "calendar", keys: "enter" },
	{ label: "Clipboard history", hint: "Command", icon: "folder", keys: "enter" },
	{ label: "Quick note", hint: "Command", icon: "chat", keys: "enter" },
	{ label: "System settings", hint: "Application", icon: "sliders", keys: "enter" },
]

const deploys = [
	{ status: "Ready", tone: "success", title: "Tighten cache headers on assets", branch: "main", sha: "9f2c1ab", when: "2m ago" },
	{ status: "Building", tone: "warning", title: "Add usage alerts to billing", branch: "billing-alerts", sha: "41d0e7c", when: "5m ago" },
	{ status: "Error", tone: "danger", title: "Move sessions to the edge store", branch: "edge-sessions", sha: "c83b55f", when: "1h ago" },
] as const

// in the order the query asks for: most events first
const rows = [
	["acc_3Pz9", "ops@harbor.dev", "pro", "18,930"],
	["acc_8Kd2", "lena@northwind.io", "pro", "1,204"],
	["acc_7Wq1", "sam@quill.app", "pro", "312"],
] as const

const filtered = (items: ReadonlyArray<Item>, query: string) => {
	const q = query.trim().toLowerCase().replace(/^\//u, "")
	return q === "" ? items : items.filter((item) => item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q))
}

const listOf = (signature: Signature) =>
	signature === "command-menu" ? commands : signature === "slash-menu" ? blocks : signature === "launcher" ? results : []

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
const BALANCE = 48210.55

/** The amount a person typed, as a number, or null while it isn't one. */
export const amountOf = (draft: string): number | null => {
	const cleaned = draft.replace(/[\s,$]/gu, "")
	if (cleaned === "") return null
	const n = Number(cleaned)
	return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}

// ---- styles --------------------------------------------------------------------------------------


const styles = stylex.create({
	frame: { inlineSize: "100%", maxInlineSize: "440px", minWidth: 0, color: color.fg },
	panel: {
		display: "grid",
		minWidth: 0,
		overflow: "hidden",
		borderRadius: corner.popover,
		boxShadow: elevation.menu,
		backgroundColor: color.overlay,
	},
	material: {
		backgroundColor: `color-mix(in srgb, ${color.overlay} calc(${elevation.opacity} * 100%), transparent)`,
		backdropFilter: `blur(${elevation.blur}) saturate(1.6)`,
	},
	modal: { borderRadius: corner.modal, boxShadow: elevation.modal },
	card: { borderRadius: corner.card, boxShadow: elevation.card, backgroundColor: color.panel },
	backdrop: {
		padding: space.xl,
		borderRadius: corner.card,
		backgroundColor: color.app,
		backgroundImage: `radial-gradient(circle at 15% 20%, color-mix(in srgb, ${signal.accent} 55%, transparent), transparent 45%), radial-gradient(circle at 85% 80%, color-mix(in srgb, ${signal.info} 50%, transparent), transparent 50%), radial-gradient(circle at 70% 10%, color-mix(in srgb, ${signal.success} 40%, transparent), transparent 40%)`,
	},
	field: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		paddingInline: space.lg,
		minBlockSize: density.row,
		borderBlockEnd: `${stroke.hairline} solid ${color.line}`,
		color: color.muted,
	},
	input: {
		flexGrow: 1,
		minWidth: 0,
		blockSize: density.row,
		padding: 0,
		borderWidth: 0,
		outline: "none",
		backgroundColor: "transparent",
		color: color.fg,
		"::placeholder": { color: color.muted },
	},
	big: { blockSize: "52px", fontSize: "18px" },
	list: { display: "grid", margin: 0, padding: space.xs, listStyle: "none" },
	group: { paddingInline: space.md, paddingBlock: space.xs, color: color.muted },
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minBlockSize: density.row,
		paddingInline: space.md,
		borderRadius: corner.control,
		cursor: "pointer",
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	itemActive: { backgroundColor: color.hover },
	itemAccent: { backgroundColor: `color-mix(in srgb, ${signal.accent} 18%, transparent)` },
	grow: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	muted: { color: color.muted },
	noShrink: { flexShrink: 0 },
	empty: { padding: space.lg, color: color.muted, textAlign: "center" },
	foot: {
		display: "flex",
		justifyContent: "space-between",
		alignItems: "center",
		gap: space.md,
		paddingInline: space.lg,
		paddingBlock: space.sm,
		borderBlockStart: `${stroke.hairline} solid ${color.line}`,
		color: color.muted,
	},
	keys: { display: "flex", gap: space.md, alignItems: "center" },

	button: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.sm,
		minBlockSize: density.control,
		paddingInline: space.lg,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: corner.control,
		backgroundColor: signal.accent,
		color: signal.onAccent,
		cursor: "pointer",
		whiteSpace: "nowrap",
		flexShrink: 0,
		transitionProperty: "transform, filter, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		filter: { default: null, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "brightness(1.06)" } },
		transform: { default: null, ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		":disabled": { opacity: state.disabled, cursor: "not-allowed", transform: "none" },
	},
	quiet: {
		backgroundColor: "transparent",
		color: color.fg,
		borderColor: color.line,
		filter: { default: null, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "none" } },
		backgroundImage: { default: null, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `linear-gradient(${color.hover}, ${color.hover})` } },
	},
	// a hard-offset button sinks into its shadow as it's pressed
	brutal: {
		borderColor: color.fg,
		boxShadow: { default: `2px 2px 0 ${color.fg}`, ":active": `0 0 0 ${color.fg}` },
		transform: { default: null, ":active": "translate(2px, 2px)" },
	},
	round: { inlineSize: density.control, paddingInline: 0, borderRadius: corner.pill },

	// status rows
	deploy: {
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr) auto",
		alignItems: "center",
		gap: space.lg,
		minBlockSize: density.row,
		paddingInline: space.lg,
		paddingBlock: space.md,
		borderBlockEnd: { default: `${stroke.hairline} solid ${color.line}`, ":last-child": "none" },
	},
	deployStatus: { display: "inline-flex", alignItems: "center", gap: space.sm, inlineSize: "6.5rem" },
	dot: { inlineSize: "8px", blockSize: "8px", borderRadius: "50%", flexShrink: 0 },
	tone: (fill: string) => ({ backgroundColor: fill }),
	tint: (fill: string) => ({ backgroundColor: `color-mix(in srgb, ${fill} 40%, ${color.panel})` }),
	deployText: { display: "grid", minWidth: 0 },
	mono: { fontFamily: family.mono },
	ellipsis: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	deployActions: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		opacity: { default: 1, "@media (hover: hover) and (pointer: fine)": { default: 0.6, [stylex.when.ancestor(":hover", signatureRow)]: 1, [stylex.when.ancestor(":focus-within", signatureRow)]: 1 } },
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
	},

	// balance card
	balance: { display: "grid", gap: space.lg, padding: space.xl },
	figure: { margin: 0, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" },
	change: { color: signal.success },
	fieldLabel: { display: "grid", gap: space.xs },
	amount: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: density.control,
		paddingInline: space.md,
		borderRadius: corner.control,
		boxShadow: { default: `inset 0 0 0 ${stroke.control} ${color.line}`, ":has(:focus-visible)": `inset 0 0 0 ${stroke.control} ${color.focusRing}` },
		outline: { default: "none", ":has(:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: 0,
		transitionProperty: "box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		backgroundColor: color.panel,
		outline: { default: "none", ":focus-within": "2px solid transparent" },
	},
	amountInput: { fontVariantNumeric: "tabular-nums" },
	between: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	invalid: { color: signal.danger },

	// slash menu
	page: { display: "grid", gap: space.sm, padding: space.xl, maxInlineSize: density.prose },
	slashLine: { display: "flex", alignItems: "center", gap: space.xs },
	slashInput: { flexGrow: 1, minWidth: 0, padding: 0, borderWidth: 0, outline: "none", backgroundColor: "transparent", color: color.fg },
	blockIcon: {
		display: "grid",
		placeItems: "center",
		inlineSize: "32px",
		blockSize: "32px",
		flexShrink: 0,
		borderRadius: corner.tag,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		backgroundColor: color.panel,
	},
	itemText: { display: "grid", minWidth: 0 },

	// chat composer
	thread: { display: "grid", gap: space.lg, maxInlineSize: density.prose },
	prose: { margin: 0 },
	sentBubble: { justifySelf: "end", maxInlineSize: "85%", paddingInline: space.lg, paddingBlock: space.md, borderRadius: corner.card, backgroundColor: color.hover, overflowWrap: "anywhere" },
	composer: { display: "grid", gap: space.sm, padding: space.md, borderRadius: corner.popover, boxShadow: elevation.menu, backgroundColor: color.overlay },
	textarea: {
		minBlockSize: "52px",
		padding: space.sm,
		borderWidth: 0,
		outline: "none",
		resize: "none",
		backgroundColor: "transparent",
		color: color.fg,
		"::placeholder": { color: color.muted },
	},
	chip: { display: "inline-flex", alignItems: "center", gap: space.xs, paddingInline: space.md, minBlockSize: `calc(${density.control} - 4px)`, borderRadius: corner.pill, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, color: color.muted },

	// query panel
	editor: {
		display: "block",
		inlineSize: "100%",
		minBlockSize: "96px",
		padding: space.lg,
		borderWidth: 0,
		outline: "none",
		resize: "vertical",
		backgroundColor: color.app,
		color: color.fg,
		boxSizing: "border-box",
	},
	table: { inlineSize: "100%", borderCollapse: "collapse", fontVariantNumeric: "tabular-nums" },
	th: { textAlign: "start", paddingInline: space.lg, paddingBlock: space.sm, color: color.muted, fontWeight: "inherit", borderBlockEnd: `${stroke.hairline} solid ${color.line}`, whiteSpace: "nowrap" },
	td: { paddingInline: space.lg, paddingBlock: space.sm, borderBlockEnd: `${stroke.hairline} solid ${color.line}`, whiteSpace: "nowrap" },
	num: { textAlign: "end" },
	scroll: { overflowX: "auto" },

	// task card
	task: { display: "grid", gap: space.lg, padding: space.xl },
	tags: { display: "flex", flexWrap: "wrap", gap: space.sm },
	tag: { display: "inline-flex", alignItems: "center", paddingInline: space.sm, minBlockSize: "22px", borderRadius: corner.tag, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, color: color.fg },
	steps: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	step: { display: "flex", alignItems: "center", gap: space.sm },
	check: {
		display: "grid",
		placeItems: "center",
		inlineSize: "18px",
		blockSize: "18px",
		flexShrink: 0,
		borderRadius: corner.tag,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.fg,
		fontSize: "12px",
		lineHeight: 1,
	},
	checked: { backgroundColor: `color-mix(in srgb, ${signal.success} 40%, ${color.panel})` },
	ask: { padding: space.md, borderRadius: corner.control, backgroundColor: color.hover },
	actions: { display: "flex", flexWrap: "wrap", gap: space.md },
})

// ---- views ---------------------------------------------------------------------------------------

type H = Html.H<ThemeSignatureMessage>

const searchKeys = (key: string) => (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" ? M.PressedKey({ key }) : undefined)

const Menu = (h: H, model: ThemeSignatureModel, options: { readonly items: ReadonlyArray<Item>; readonly label: string; readonly placeholder: string; readonly accent?: boolean; readonly big?: boolean; readonly groups?: boolean }) => {
	const items = filtered(options.items, model.query)
	const active = Math.min(model.active, items.length - 1)
	const id = (index: number) => h.id("item", String(index))
	return [
		h.div.attrs(sx(styles.field, options.big && styles.big)).children(
			SpecIcon(h, "search"),
			h.input
				.attrs({
					type: "text",
					role: "combobox",
					"aria-label": options.label,
					"aria-expanded": "true",
					"aria-controls": h.id("list"),
					"aria-activedescendant": items.length === 0 ? undefined : id(active),
					placeholder: options.placeholder,
					autocomplete: "off",
					...sx(styles.input, typeStyle(options.big === true ? "section" : "control"), options.big && styles.big),
				})
				.value(model.query)
				.on("input", ({ value }) => M.UpdatedQuery({ query: value }))
				.on("keydown", ({ key }) => searchKeys(key), { preventDefault: true }),
			options.big === true ? null : Kbd(h, "esc", { size: "sm" }),
		),
		h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty, typeStyle("control")) }).children(items.length === 0 ? t(h, "themeSignature.nothingMatchesQuery", { query: model.query }) : null),
		!(items.length === 0) && h.ul.attrs({ id: h.id("list"), role: "listbox", "aria-label": options.label, ...sx(styles.list) }).children(
				items.map((item, index) => {
					const showGroup = options.groups === true && (index === 0 || items[index - 1]!.hint !== item.hint)
					return h.li.key(item.label).attrs({ role: "presentation" }).children(
						showGroup ? h.div.attrs({ "aria-hidden": "true", ...sx(styles.group, typeStyle("meta")) }).children(item.hint) : null,
						h.div
							.attrs({
								id: id(index),
								role: "option",
								"aria-selected": index === active ? "true" : "false",
								...sx(styles.item, typeStyle("control"), index === active && (options.accent === true ? styles.itemAccent : styles.itemActive)),
							})
							.on("pointermove", M.HoveredItem({ index }))
							.on("click", M.ClickedItem({ index }))
							.children(
								SpecIcon(h, item.icon),
								h.span.attrs(sx(styles.grow)).children(item.label),
								options.groups === true ? null : h.span.attrs(sx(styles.muted, styles.noShrink, typeStyle("meta"))).children(item.hint),
								item.keys === undefined || (options.accent === true && index !== active) ? null : Kbd(h, item.keys, { size: "sm" }),
							),
					)
				}),
			),
	]
}

const picked = (h: H, model: ThemeSignatureModel, items: ReadonlyArray<Item>, verb: string) => {
	const item = model.picked === null ? undefined : filtered(items, model.query)[model.picked]
	return h.p.attrs({ role: "status", ...sx(styles.foot, typeStyle("meta")) }).children(
		item === undefined ? h.span.children(t(h, "themeSignature.toMoveToPick")) : h.span.children(`${verb} “${item.label}”`),
	)
}

const CommandMenu = (h: H, model: ThemeSignatureModel) =>
	h.div.attrs(sx(styles.frame)).children(
		h.div.attrs(sx(styles.panel, styles.material, styles.modal)).children(
			Menu(h, model, { items: commands, label: t(h, "themeSignature.commands"), placeholder: t(h, "themeSignature.typeACommandOr"), groups: true }),
			picked(h, model, commands, "Ran"),
		),
	)

const StatusRow = (h: H, model: ThemeSignatureModel) =>
	h.div.attrs(sx(styles.frame, styles.card)).children(
		deploys.map((d, index) =>
			h.div.key(d.sha).attrs(sx(styles.deploy, signatureRow)).children(
				h.span.attrs(sx(styles.deployStatus, typeStyle("control"))).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, styles.tone(signal[d.tone])) }),
					index === 2 && model.done ? t(h, "themeSignature.queued") : d.status,
				),
				h.span.attrs(sx(styles.deployText)).children(
					h.span.attrs(sx(styles.ellipsis, typeStyle("control"))).children(d.title),
					h.span.attrs(sx(styles.ellipsis, styles.muted, styles.mono, typeStyle("meta"))).children(`${d.branch} · ${d.sha}`),
				),
				h.span.attrs(sx(styles.deployActions)).children(
					h.span.attrs(sx(styles.muted, typeStyle("meta"))).children(d.when),
					index === 2
						? h.button.attrs({ type: "button", disabled: model.done ? "" : undefined, ...sx(styles.button, styles.quiet, typeStyle("control")) }).on("click", M.ClickedPrimary()).children(model.done ? t(h, "themeSignature.queued") : t(h, "themeSignature.redeploy"))
						: null,
				),
			),
		),
	)

const BalanceCard = (h: H, model: ThemeSignatureModel) => {
	const amount = amountOf(model.draft)
	const over = amount !== null && amount > BALANCE
	const invalid = model.draft.trim() !== "" && amount === null
	const disabled = amount === null || amount === 0 || over || model.done
	return h.div.attrs(sx(styles.frame, styles.card, styles.balance)).children(
		h.div.children(
			h.p.attrs(sx(styles.muted, typeStyle("meta"))).children(t(h, "themeSignature.availableBalance")),
			h.p.attrs(sx(styles.figure, typeStyle("figure"))).children(money.format(model.done && amount !== null ? BALANCE - amount : BALANCE)),
			h.p.attrs(sx(styles.change, typeStyle("meta"))).children(t(h, "themeSignature.thisMonth")),
		),
		h.label.attrs(sx(styles.fieldLabel)).children(
			h.span.attrs(sx(typeStyle("control"))).children(t(h, "themeSignature.payoutAmount")),
			h.span.attrs(sx(styles.amount)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.muted) }).children("$"),
				h.input
					.attrs({
						type: "text",
						inputmode: "decimal",
						placeholder: "0.00",
						"aria-invalid": invalid || over ? "true" : undefined,
						"aria-describedby": h.id("hint"),
						disabled: model.done ? "" : undefined,
						...sx(styles.input, styles.amountInput, typeStyle("body")),
					})
					.value(model.draft)
					.on("input", ({ value }) => M.UpdatedDraft({ draft: value })),
			),
		),
		h.div.attrs(sx(styles.between)).children(
			h.span.attrs({ id: h.id("hint"), role: "status", ...sx(typeStyle("meta"), invalid || over ? styles.invalid : styles.muted) }).children(
				model.done ? t(h, "themeSignature.payoutOnItsWay") : (invalid ? t(h, "themeSignature.enterAnAmountSuch") : (over ? t(h, "themeSignature.thatSMoreThan", { format: money.format(BALANCE) }) : (amount === null ? t(h, "themeSignature.arrivesInBusinessDays") : t(h, "themeSignature.formatLeftAfterThis", { format: money.format(BALANCE - amount) })))),
			),
			h.button.attrs({ type: "button", disabled: disabled ? "" : undefined, ...sx(styles.button, typeStyle("control")) }).on("click", M.ClickedPrimary()).children(model.done ? t(h, "themeSignature.sent") : t(h, "themeSignature.sendPayout")),
		),
	)
}

const SlashMenu = (h: H, model: ThemeSignatureModel) =>
	h.div.attrs(sx(styles.frame)).children(
		h.div.attrs(sx(styles.page)).children(
			h.p.attrs(sx(styles.prose, typeStyle("body"))).children(t(h, "themeSignature.launchNotesForThe")),
			h.div.attrs(sx(styles.slashLine, typeStyle("body"))).children(
				h.span.attrs({ "aria-hidden": "true" }).children("/"),
				h.input
					.attrs({
						type: "text",
						"aria-label": t(h, "themeSignature.filterBlocks"),
						placeholder: t(h, "themeSignature.filter"),
						role: "combobox",
						"aria-expanded": "true",
						"aria-controls": h.id("list"),
						...sx(styles.slashInput, typeStyle("body")),
					})
					.value(model.query)
					.on("input", ({ value }) => M.UpdatedQuery({ query: value }))
					.on("keydown", ({ key }) => searchKeys(key), { preventDefault: true }),
			),
			h.div.attrs(sx(styles.panel)).children(
				(() => {
					const items = filtered(blocks, model.query)
					const active = Math.min(model.active, items.length - 1)
					return [
						h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty, typeStyle("control")) }).children(items.length === 0 ? t(h, "themeSignature.noBlocksMatchPress") : null),
						items.length > 0 && h.ul.attrs({ id: h.id("list"), role: "listbox", "aria-label": t(h, "themeSignature.blocks"), ...sx(styles.list) }).children(
							h.li.attrs({ role: "presentation", ...sx(styles.group, typeStyle("meta")) }).children(t(h, "themeSignature.basicBlocks")),
							items.map((item, index) =>
								h.li.key(item.label).attrs({ role: "option", "aria-selected": index === active ? "true" : "false", ...sx(styles.item, index === active && styles.itemActive) })
									.on("pointermove", M.HoveredItem({ index }))
									.on("click", M.ClickedItem({ index }))
									.children(
										h.span.attrs(sx(styles.blockIcon)).children(SpecIcon(h, item.icon)),
										h.span.attrs(sx(styles.itemText)).children(
											h.span.attrs(sx(typeStyle("control"))).children(item.label),
											h.span.attrs(sx(styles.muted, typeStyle("meta"))).children(item.hint),
										),
									),
							),
						),
					]
				})(),
				picked(h, model, blocks, "Added"),
			),
		),
	)

const ChatComposer = (h: H, model: ThemeSignatureModel) =>
	h.div.attrs(sx(styles.frame, styles.thread)).children(
		h.p.attrs(sx(styles.prose, typeStyle("body"))).children(
			t(h, "themeSignature.theDraftReadsWell"),
		),
		model.sent === "" ? null : h.p.attrs(sx(styles.sentBubble, typeStyle("control"))).children(model.sent),
		h.form.attrs(sx(styles.composer)).on("submit", M.ClickedPrimary()).children(
			h.textarea
				.attrs({ "aria-label": t(h, "themeSignature.reply"), placeholder: t(h, "themeSignature.reply2"), rows: "2", ...sx(styles.textarea, typeStyle("control")) })
				.value(model.draft)
				.on("input", ({ value }) => M.UpdatedDraft({ draft: value }))
				.on("keydown", ({ key, shift }) => (key === "Enter" && !shift ? M.ClickedPrimary() : undefined), { preventDefault: true }),
			h.div.attrs(sx(styles.between)).children(
				h.span.attrs(sx(styles.chip, typeStyle("meta"))).children(SpecIcon(h, "sliders"), t(h, "themeSignature.thoughtful")),
				h.button
					.attrs({ type: "submit", "aria-label": t(h, "themeSignature.send"), disabled: model.draft.trim() === "" ? "" : undefined, ...sx(styles.button, styles.round) })
					.children(h.span.attrs({ "aria-hidden": "true" }).children("↑")),
			),
		),
	)

// A server-rendered page writes a textarea empty, and hydration keeps that, so the starting query is
// filled in once the editor is on the page.
const FillDraft = /* @__PURE__ */ Mount.make("ThemeSignature.FillDraft", { args: { text: Schema.String } }, (node: HTMLTextAreaElement, { text }) =>
	Effect.sync(() => {
		if (node.value === "" && text !== "") node.value = text
		return Component.noop
	}),
)

const QueryPanel = (h: H, model: ThemeSignatureModel) =>
	h.div.attrs(sx(styles.frame, styles.panel, styles.card)).children(
		h.div.attrs(sx(styles.foot)).children(
			h.span.attrs(sx(styles.mono, typeStyle("meta"))).children(t(h, "themeSignature.accountsSql")),
			h.span.attrs(sx(styles.keys)).children(
				Kbd(h, "mod+enter", { size: "sm" }),
				h.button.attrs({ type: "button", ...sx(styles.button, typeStyle("control")) }).on("click", M.ClickedPrimary()).children(model.done ? t(h, "themeSignature.runAgain") : t(h, "themeSignature.run")),
			),
		),
		h.textarea
			.attrs({ "aria-label": t(h, "themeSignature.query"), spellcheck: "false", rows: "5", ...sx(styles.editor, typeStyle("code")) })
			.value(model.draft)
			.onMount(FillDraft({ text: model.draft }))
			.on("input", ({ value }) => M.UpdatedDraft({ draft: value }))
			.on("keydown", ({ key, meta, ctrl }) => (key === "Enter" && (meta || ctrl) ? M.ClickedPrimary() : undefined), { preventDefault: true }),
		model.done
			? h.div.attrs(sx(styles.scroll)).children(
				h.table.attrs(sx(styles.table, typeStyle("code"))).children(
					h.thead.children(h.tr.children(["id", "email", "plan", "events"].map((c) => h.th.key(c).attrs({ scope: "col", ...sx(styles.th, c === "events" && styles.num) }).children(c)))),
					h.tbody.children(rows.map((r) => h.tr.key(r[0]).children(r.map((cell, i) => h.td.key(String(i)).attrs(sx(styles.td, i === 3 && styles.num)).children(cell))))),
				),
			)
			: h.p.attrs(sx(styles.empty, typeStyle("meta"))).children(t(h, "themeSignature.runTheQueryTo")),
		h.p.attrs({ role: "status", ...sx(styles.foot, styles.mono, typeStyle("meta")) }).children(model.done ? t(h, "themeSignature.rowsMs") : t(h, "themeSignature.notRunYet")),
	)

const Launcher = (h: H, model: ThemeSignatureModel) =>
	h.div.attrs(sx(styles.frame, styles.backdrop)).children(
		h.div.attrs(sx(styles.panel, styles.material, styles.modal)).children(
			Menu(h, model, { items: results, label: t(h, "themeSignature.searchForAppsAnd"), placeholder: t(h, "themeSignature.searchForAppsAnd2"), accent: true, big: true }),
			h.div.attrs(sx(styles.foot, typeStyle("meta"))).children(
				h.span.children(model.picked === null ? t(h, "themeSignature.results") : t(h, "themeSignature.openedValue", { value: (filtered(results, model.query)[model.picked]?.label ?? "") })),
				h.span.attrs(sx(styles.keys)).children(t(h, "themeSignature.open"), Kbd(h, "enter", { size: "sm" }), t(h, "themeSignature.actions"), Kbd(h, "mod+k", { size: "sm" })),
			),
		),
	)

const TaskCard = (h: H, model: ThemeSignatureModel) =>
	h.div.attrs(sx(styles.frame, styles.card, styles.task)).children(
		h.div.attrs(sx(styles.tags)).children(
			h.span.attrs(sx(styles.tag, styles.tint(signal.info), typeStyle("meta"))).children(t(h, "themeSignature.agent")),
			h.span.attrs(sx(styles.tag, styles.tint(signal.danger), typeStyle("meta"))).children(t(h, "themeSignature.research")),
			h.span.attrs(sx(styles.tag, styles.tint(model.done ? signal.success : signal.warning), typeStyle("meta"))).children(model.done ? t(h, "themeSignature.approved") : t(h, "themeSignature.waitingOnYou")),
		),
		h.h4.attrs(sx(styles.prose, typeStyle("cardTitle"))).children(t(h, "themeSignature.draftTheSpringLaunch")),
		h.ul.attrs({ "aria-label": t(h, "themeSignature.steps"), ...sx(styles.steps) }).children(
			["Read last quarter’s notes", "Pull signups by week", "Write the first draft"].map((step) =>
				h.li.key(step).attrs(sx(styles.step, typeStyle("control"))).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.check, styles.checked) }).children("✓"), h.span.children(step)),
			),
			h.li.attrs(sx(styles.step, typeStyle("control"))).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.check, model.done && styles.checked) }).children(model.done ? "✓" : ""),
				h.span.children(t(h, "themeSignature.sendItToThe")),
			),
		),
		h.p.attrs({ role: "status", ...sx(styles.ask, typeStyle("control")) }).children(
			model.done ? t(h, "themeSignature.sentToLaunchPeople") : t(h, "themeSignature.theAgentWantsTo"),
		),
		h.div.attrs(sx(styles.actions)).children(
			h.button.attrs({ type: "button", disabled: model.done ? "" : undefined, ...sx(styles.button, styles.brutal, typeStyle("control")) }).on("click", M.ClickedPrimary()).children(model.done ? t(h, "themeSignature.approved") : t(h, "themeSignature.approve")),
			h.button.attrs({ type: "button", ...sx(styles.button, styles.quiet, styles.brutal, typeStyle("control")) }).children(t(h, "themeSignature.editFirst")),
		),
	)

const query = "select id, email, plan, events\nfrom accounts\nwhere plan = 'pro'\norder by events desc\nlimit 3;"

/** One design language's signature piece, working: type in it, move through it, press its action. */
export const ThemeSignature = /* @__PURE__ */ Html.component({
	name: "ThemeSignature",
	props: Schema.Struct({ signature: Signature }),
	model: ThemeSignatureModel,
	message: ThemeSignatureMessage,
	reads: { locale: localeSource },
	restore: false,
}).make({
	init: ({ props }) => ({ query: "", active: 0, done: false, draft: props.signature === "query-panel" ? query : "", sent: "", picked: null }),
	update: {
		UpdatedQuery: ($, { query: value }) => $.evolve({ query: value, active: 0, picked: null }),
		PressedKey: ($, { key }) => {
			const count = filtered(listOf($.props.signature), $.model.query).length
			if (count === 0) return $.model
			if (key === "Enter") return $.evolve({ picked: Math.min($.model.active, count - 1) })
			const step = key === "ArrowDown" ? 1 : -1
			return $.evolve({ active: (Math.min($.model.active, count - 1) + step + count) % count })
		},
		HoveredItem: ($, { index }) => ($.model.active === index ? $.model : $.evolve({ active: index })),
		ClickedItem: ($, { index }) => $.evolve({ active: index, picked: index }),
		UpdatedDraft: ($, { draft }) => $.evolve({ draft }),
		ClickedPrimary: ($) => {
			switch ($.props.signature) {
				case "chat-composer":
					return $.model.draft.trim() === "" ? $.model : $.evolve({ sent: $.model.draft.trim(), draft: "" })
				case "balance-card": {
					const amount = amountOf($.model.draft)
					return amount === null || amount === 0 || amount > BALANCE ? $.model : $.evolve({ done: true })
				}
				default:
					return $.evolve({ done: true })
			}
		},
	},
	view: (h, model): View.Content<ThemeSignatureMessage> => {
		switch (h.props.signature) {
			case "command-menu": return CommandMenu(h, model)
			case "status-row": return StatusRow(h, model)
			case "balance-card": return BalanceCard(h, model)
			case "slash-menu": return SlashMenu(h, model)
			case "chat-composer": return ChatComposer(h, model)
			case "query-panel": return QueryPanel(h, model)
			case "launcher": return Launcher(h, model)
			case "task-card": return TaskCard(h, model)
		}
	},
})
