import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import {
	ALL, allowsConnect, canStart, type CatalogConnector, categoriesOf, checkedValues, ConnectorCardEvents, ConnectorCardLogic, ConnectorCardMessage,
	type ConnectorCardModel, type ConnectorCardProps, ConnectorCatalogEvents, ConnectorCatalogLogic, ConnectorCatalogMessage, type ConnectorCatalogModel,
	type ConnectorCatalogProps, connectorStatusText, filterConnectors, isConnected, mayApply, mayConnect, mayDisconnect, needsReconnect, searchableOf, statusWords,
} from "./Connect.core.ts"
import { Button, buttonStyle } from "./Button.ts"
import { field } from "./FormControls.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, elevation, font, leading, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { EmptyState } from "./EmptyState.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { labels } from "./Locale.ts"
import { connectLabels } from "./locale/en/connect.ts"
import { firstLetter } from "./domain/Format.ts"

const { t } = labels(connectLabels)

export {
	CatalogConnector, ConnectorCardEvents, ConnectorCardMessage, ConnectorCardModel, ConnectorCardProps, ConnectorCatalogEvents, ConnectorCatalogMessage,
	ConnectorCatalogModel, ConnectorCatalogProps, ConnectorStatus, ConnectorStep, connectorStatusText, filterConnectors,
} from "./Connect.core.ts"

// Connections: an outside app, account or server an agent can use, and where it stands.
//
// - `ConnectorCard`: one connector: its status (available, connecting, connected, syncing, connected
//   with limits, expired, not working, waiting for approval, disconnecting, disconnected, not
//   available), the account and owner, what uses it, and one next step: Connect, Reconnect, or
//   Disconnect after an inline confirm that says what stops. Optional "applies to" checkboxes say
//   where it may be used.
// - `ConnectorCatalog`: a native search field and category filter over cards.
//
// Every step only asks: the app runs the OAuth flow, the key entry (Secrets) or the revocation, and
// sends the new status back as a prop.

const agentIdOf = (props: ConnectorCardProps) => props.agentId ?? `connector:${props.id}`

/**
 * Agents read the status, account and where it applies. Connect and Reconnect only start the flow
 * for the person; Disconnect is consequential, and so is widening where it applies.
 */
const ConnectorCardAgent = Agent.contract({
	component: "ConnectorCard",
	message: ConnectorCardMessage,
	id: agentIdOf,
	label: (_model: ConnectorCardModel, props) => `${props.name} connector`,
	snapshot: {
		schema: Schema.Struct({
			name: Schema.String,
			status: Schema.String,
			detail: Schema.NullOr(Schema.String),
			account: Schema.NullOr(Schema.String),
			owner: Schema.NullOr(Schema.String),
			usedBy: Schema.NullOr(Schema.String),
			permissions: Schema.Array(Schema.String),
			locked: Schema.NullOr(Schema.String),
			appliesTo: Schema.NullOr(Schema.Array(Schema.String)),
		}),
		from: (_model, props) => ({
			name: props.name,
			status: connectorStatusText(props),
			detail: props.detail ?? null,
			account: props.account ?? null,
			owner: props.owner ?? null,
			usedBy: props.usedBy ?? null,
			permissions: props.permissions ?? [],
			locked: props.lockedReason ?? props.requiredReason ?? null,
			appliesTo: props.appliesTo === undefined ? null : checkedValues(props),
		}),
	},
	choices: (_model, props) => (props.appliesTo?.options ?? []).map((o) => ({ value: o.value, label: o.label })),
	actions: {
		ClickedConnect: {
			description: "Start connecting. The person finishes the sign-in; you never handle credentials.",
			enabled: (_model, props) => mayConnect(props) && canStart(props.status),
		},
		ClickedReconnect: {
			description: "Start reconnecting an expired or broken connection. The person finishes the sign-in.",
			enabled: (_model, props) => mayConnect(props) && needsReconnect(props.status),
		},
		ConfirmedDisconnect: {
			description: "Disconnect. Name { name, account } as the target.",
			consequential: true,
			target: (_model, props) => ({ name: props.name, account: props.account ?? null }),
			enabled: (_model, props) => mayDisconnect(props),
			settled: (_model, props) => !isConnected(props.status),
		},
		ToggledApplies: {
			description:
				"Check or uncheck one place it applies to (value from page_query). Checking widens access: name the checked values as the target.",
			consequential: (_model, _props, message: { readonly checked: boolean }) => message.checked,
			target: (_model, props) => ({ appliesTo: checkedValues(props) }),
			enabled: (_model, props) => (props.appliesTo?.options ?? []).some((o) => mayApply(props, o.value)),
			check: (_model, props, message: { readonly value: string }) =>
				mayApply(props, message.value) ? undefined : `${message.value} can't be changed here.`,
			settled: (_model, props, message: { readonly value: string; readonly checked: boolean }) =>
				checkedValues(props).includes(message.value) === message.checked,
		},
	},
})

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		minWidth: 0,
		padding: space.xl,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		color: color.fg,
		fontSize: font.base,
	},
	row: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		minWidth: 0,
		paddingBlock: space.lg,
		paddingInline: space.lg,
		color: color.fg,
		fontSize: font.base,
		// a narrow row puts its buttons under the words, not in a column beside them
		containerType: "inline-size",
	},
	head: { display: "flex", alignItems: "flex-start", gap: space.lg, minWidth: 0, flexWrap: { default: "nowrap", "@container (max-width: 519px)": "wrap" } },
	icon: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 32,
		height: 32,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.fg,
		fontWeight: weight.semibold,
		fontSize: font.base,
		overflow: "hidden",
	},
	iconImage: { width: 20, height: 20, objectFit: "contain" },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, flexBasis: 0, minWidth: 0 },
	nameRow: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm },
	name: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, letterSpacing: tracking.title },
	description: { margin: 0, color: color.muted, lineHeight: leading.body },
	meta: { margin: 0, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	detail: { margin: 0, color: color.faint, fontSize: font.sm },
	detailWarn: { color: color.warning },
	detailDanger: { color: color.danger },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, flexShrink: 0 },
	rowActions: {
		flexBasis: { default: "auto", "@container (max-width: 519px)": "100%" },
		paddingInlineStart: { default: 0, "@container (max-width: 519px)": `calc(32px + ${space.lg})` },
	},
	indent: { paddingInlineStart: `calc(32px + ${space.lg})` },
	link: { textDecoration: "none" },
	locked: { color: color.faint, fontSize: font.sm },
	permissions: {
		display: "flex",
		flexWrap: "wrap",
		gap: space.xs,
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	permission: {
		paddingInline: space.sm,
		borderRadius: corner.pill,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.medium,
		// eslint-disable-next-line leading/role -- the line is the chip's height, so the text sits centered
		lineHeight: "20px",
	},
	fieldset: {
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		margin: 0,
		padding: 0,
		borderWidth: 0,
		minWidth: 0,
	},
	legend: { padding: 0, marginBottom: space.xs, color: color.muted, fontSize: font.sm },
	option: { display: "flex", alignItems: "center", gap: space.sm, minHeight: `calc(${density.control} - 8px)`, fontSize: font.base },
	optionLocked: { color: color.faint },
	checkbox: {
		width: 14,
		height: 14,
		margin: 0,
		accentColor: color.accent,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	optionNote: { color: color.faint, fontSize: font.sm },
	confirm: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	confirmText: { margin: 0, lineHeight: leading.body },
	confirmWarning: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	// catalog
	catalog: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.md },
	search: { flexGrow: 1, minWidth: 200, maxWidth: 360 },
	select: { height: density.control, paddingInline: space.md, borderRadius: corner.control },
	count: { margin: 0, color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	grid: {
		display: "grid",
		gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
		gap: space.lg,
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	// a card fills its cell, so cards in a row end together
	gridItem: { display: "grid" },
	list: {
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		overflow: "hidden",
	},
	listItem: {
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
})

const KeepButton = /* @__PURE__ */ Html.ref("Connect.keep", "button")
const DisconnectButton = /* @__PURE__ */ Html.ref("Connect.disconnect", "button")

/** One connector: what it is, where it stands, and one next step. */
export const ConnectorCard = /* @__PURE__ */ Html.component(ConnectorCardLogic).make({
	subscriptions: ($) => [ConnectorCardAgent($)],
	// the core decides; these move the browser's focus to Keep, and back to Disconnect
	update: {
		ClickedDisconnect: ($) => ($.model.confirming ? $.run(HtmlCommand.focus(KeepButton, () => ConnectorCardMessage.CompletedFocus())) : $.model),
		ClickedKeep: ($) => $.run(HtmlCommand.focus(DisconnectButton, () => ConnectorCardMessage.CompletedFocus())),
	},
	view: (h, model) => {
		const props = h.props
		const words = statusWords[props.status]
		const base = agentIdOf(props).replaceAll(/[^A-Za-z0-9_-]+/g, "-")
		const nameId = `${base}-name`
		const busy = props.status === "connecting" || props.status === "disconnecting"
		const confirming = model.confirming && mayDisconnect(props)
		const step = (() => {
			if (busy) {
				return false
			}
			if (props.lockedReason !== undefined && !isConnected(props.status)) {
				return h.span.attrs(sx(styles.locked)).children(props.lockedReason)
			}
			if (canStart(props.status) && mayConnect(props)) {
				return Button(h, { size: "sm", tone: "primary" })
					.attrs({ "aria-describedby": nameId })
					.on("click", ConnectorCardMessage.ClickedConnect())
					.children(props.connectLabel ?? t(h, "connect.connect"))
			}
			if (needsReconnect(props.status) && mayConnect(props)) {
				return Button(h, { size: "sm" })
					.attrs({ "aria-describedby": nameId })
					.on("click", ConnectorCardMessage.ClickedReconnect())
					.children(t(h, "connect.reconnect"))
			}
			if (isConnected(props.status) && props.requiredReason !== undefined) {
				return h.span.attrs(sx(styles.locked)).children(props.requiredReason)
			}
			if (mayDisconnect(props) && !confirming) {
				return Button(h, { size: "sm", emphasis: "ghost" })
					.ref(DisconnectButton)
					.attrs({ "aria-describedby": nameId })
					.on("click", ConnectorCardMessage.ClickedDisconnect())
					.children(t(h, "connect.disconnect"))
			}
			return false
		})()
		const secondary =
			props.secondary !== undefined &&
			(props.secondary.href !== undefined
				? h.a
						.attrs({ href: props.secondary.href, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.link) })
						.children(props.secondary.label)
				: Button(h, { size: "sm", emphasis: "ghost" })
						.on("click", ConnectorCardMessage.ClickedSecondary())
						.children(props.secondary.label))
		const meta = [props.account, props.owner, props.usedBy].filter((part) => part !== undefined).join(" · ")
		const row = props.layout === "row"
		return h.article
			.attrs({
				"aria-labelledby": nameId,
				"aria-busy": busy ? "true" : undefined,
				...sx(row ? styles.row : styles.card),
			})
			.children(
				h.div
					.attrs(sx(styles.head))
					.children(
						h.span
							.attrs({ "aria-hidden": "true", ...sx(styles.icon) })
							.children(
								props.icon === undefined
									? firstLetter(props.name)
									: h.img.attrs({ src: props.icon, alt: "", ...sx(styles.iconImage) }),
							),
						h.div
							.attrs(sx(styles.text))
							.children(
								h.div
									.attrs(sx(styles.nameRow))
									.children(
										h.h3.attrs({ id: nameId, ...sx(styles.name) }).children(props.name),
										words !== null &&
											StatusBadge(h, { tone: words.tone, label: props.statusLabel ?? t(h, words.label) }),
									),
								props.description !== undefined && h.p.attrs(sx(styles.description)).children(props.description),
								meta !== "" && h.p.attrs(sx(styles.meta)).children(meta),
								props.detail !== undefined &&
									h.p
										.attrs({
											role: busy ? "status" : undefined,
											...sx(
												styles.detail,
												(props.status === "expired" || props.status === "limited") && styles.detailWarn,
												props.status === "failed" && styles.detailDanger,
											),
										})
										.children(props.detail),
							),
						row && h.div.attrs(sx(styles.actions, styles.rowActions)).children(step, secondary),
					),
				props.permissions !== undefined &&
					props.permissions.length > 0 &&
					h.ul
						.attrs({ "aria-label": t(h, "connect.whatNameCanDo", { name: props.name }), ...sx(styles.permissions, styles.indent) })
						.children(...props.permissions.map((p) => h.li.key(p).attrs(sx(styles.permission)).children(p))),
				props.appliesTo !== undefined &&
					h.fieldset
						.attrs(sx(styles.fieldset, styles.indent))
						.children(
							h.legend.attrs(sx(styles.legend)).children(props.appliesTo.legend),
							...props.appliesTo.options.map((option) => {
								const locked = option.lockedReason !== undefined || !allowsConnect(props)
								return h.label
									.key(option.value)
									.attrs(sx(styles.option, locked && styles.optionLocked))
									.children(
										h.input
											.attrs({ type: "checkbox", name: `${base}-applies`, value: option.value, ...sx(styles.checkbox) })
											.checked(option.checked)
											.disabled(locked)
											.on("change", ({ checked }) =>
												ConnectorCardMessage.ToggledApplies({ value: option.value, checked }),
											),
										option.label,
										option.lockedReason !== undefined &&
											h.span.attrs(sx(styles.optionNote)).children(`· ${option.lockedReason}`),
									)
							}),
						),
				!row &&
					(step !== false || secondary !== false) &&
					h.div.attrs(sx(styles.actions, styles.indent)).children(step, secondary),
				confirming &&
					h.div
						.attrs({ role: "group", "aria-label": t(h, "connect.disconnectName", { name: props.name }), ...sx(styles.confirm) })
						// Escape keeps it, as the Keep button does
						.on("keydown", ({ key }) => (key === "Escape" ? ConnectorCardMessage.ClickedKeep() : undefined), { preventDefault: true })
						.children(
							h.p
								.attrs(sx(styles.confirmText))
								.children(
									t(h, "connect.disconnectNameValueAgents", { name: props.name, value: (props.account === undefined ? "" : ` (${props.account})`) }),
								),
							props.disconnectWarning !== undefined &&
								h.p.attrs(sx(styles.confirmWarning)).children(props.disconnectWarning),
							h.div
								.attrs(sx(styles.actions))
								.children(
									Button(h, { size: "sm" }).ref(KeepButton).on("click", ConnectorCardMessage.ClickedKeep()).children(t(h, "connect.keepIt")),
									Button(h, { size: "sm", tone: "danger" })
										.on("click", ConnectorCardMessage.ConfirmedDisconnect())
										.children(t(h, "connect.disconnect")),
								),
						),
			)
	},
})

// ---------------------------------------------------------------------------
// ConnectorCatalog
// ---------------------------------------------------------------------------

/** Agents search the catalog; each card has its own contract for connecting. */
const ConnectorCatalogAgent = Agent.contract({
	component: "ConnectorCatalog",
	message: ConnectorCatalogMessage,
	id: (props: ConnectorCatalogProps) => props.agentId ?? `catalog:${props.label}`,
	label: (_model: ConnectorCatalogModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			query: Schema.String,
			category: Schema.NullOr(Schema.String),
			shown: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, status: Schema.String })),
		}),
		from: (model, props) => ({
			query: model.query,
			category: model.category === ALL ? null : model.category,
			shown: filterConnectors(props.connectors, model.query, model.category).map((c) => ({
				id: c.agentId ?? `connector:${c.id}`,
				name: c.name,
				status: connectorStatusText(c),
			})),
		}),
	},
	choices: (_model, props) => categoriesOf(props.connectors).map((c) => ({ value: c, label: c })),
	actions: {
		UpdatedQuery: { description: "Search connectors by name or description" },
		PickedCategory: {
			description: 'Show one category (value from page_query), or "" for all',
			check: (_model, props, message: { readonly category: string }) =>
				message.category === ALL || categoriesOf(props.connectors).includes(message.category)
					? undefined
					: `There's no category ${message.category}.`,
		},
	},
})

/** A searchable set of connectors, as a grid of cards or a list of rows. */
export const ConnectorCatalog = /* @__PURE__ */ Html.component(ConnectorCatalogLogic).make({
	subscriptions: ($) => [ConnectorCatalogAgent($)],
	view: (h, model) => {
		const props = h.props
		const base = (props.agentId ?? props.label).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		const categories = categoriesOf(props.connectors)
		const shown = filterConnectors(props.connectors, model.query, model.category)
		const filtered = model.query.trim() !== "" || model.category !== ALL
		const layout = props.layout ?? "card"
		const searchable = searchableOf(props)
		const card = (connector: CatalogConnector) => {
			const { category: _, ...cardProps } = connector
			return ConnectorCard(h, {
				key: connector.id,
				props: { ...cardProps, layout },
				onEmit: {
					RequestedConnect: () => ConnectorCatalogMessage.ConnectorAsked({ id: connector.id, event: "connect" }),
					RequestedReconnect: () => ConnectorCatalogMessage.ConnectorAsked({ id: connector.id, event: "reconnect" }),
					RequestedDisconnect: () =>
						ConnectorCatalogMessage.ConnectorAsked({ id: connector.id, event: "disconnect" }),
					RequestedSecondary: () => ConnectorCatalogMessage.ConnectorAsked({ id: connector.id, event: "secondary" }),
					RequestedApplies: ({ values }) => ConnectorCatalogMessage.ConnectorApplies({ id: connector.id, values }),
				},
			})
		}
		return h.section.attrs({ "aria-label": props.label, ...sx(styles.catalog) }).children(
			searchable &&
			h.div
				.attrs({ role: "search", ...sx(styles.toolbar) })
				.children(
					h.label
						.attrs(sx(field.label, styles.search))
						.children(
							t(h, "connect.searchLabel", { label: props.label.toLocaleLowerCase() }),
							h.input
								.attrs({
									type: "search",
									name: `${base}-search`,
									autocomplete: "off",
									placeholder: props.searchPlaceholder ?? t(h, "connect.nameOrWhatIt"),
									"aria-controls": `${base}-results`,
									...sx(field.input),
								})
								.value(model.query)
								.on("input", ({ value }) => ConnectorCatalogMessage.UpdatedQuery({ query: value })),
						),
					categories.length > 1 &&
						h.label
							.attrs(sx(field.label))
							.children(
								t(h, "connect.category"),
								h.select
									.attrs({ name: `${base}-category`, "aria-controls": `${base}-results`, ...sx(field.input, styles.select) })
									.on("change", ({ value }) => ConnectorCatalogMessage.PickedCategory({ category: value }))
									.children(
										h.option.attrs({ value: ALL }).selected(model.category === ALL).children(t(h, "connect.all")),
										...categories.map((c) =>
											h.option.key(c).attrs({ value: c }).selected(model.category === c).children(c),
										),
									),
							),
				),
			h.p
					.attrs({ role: "status", ...sx(liveRegion.quiet, styles.count) })
					.children(searchable ? filtered ? t(h, "connect.lengthOfLengthShown", { length: shown.length, length2: props.connectors.length }) : "" : null),
			shown.length === 0
				? EmptyState(h, {
						title: filtered ? t(h, "connect.nothingMatches") : (props.emptyTitle ?? t(h, "connect.nothingToConnectYet")),
						...(filtered
							? {
									hint: t(h, "connect.tryAnotherNameOr"),
									actions: [
										Button(h, { size: "sm" }).on("click", ConnectorCatalogMessage.ClearedFilters()).children(t(h, "connect.clearFilters")),
									],
								}
							: props.emptyHint === undefined
								? {}
								: { hint: props.emptyHint }),
					})
				: h.ul
						.attrs({ id: `${base}-results`, ...sx(layout === "row" ? styles.list : styles.grid) })
						.children(
							...shown.map((c) => h.li.key(c.id).attrs(sx(layout === "row" ? styles.listItem : styles.gridItem)).children(card(c))),
						),
		)
	},
})
