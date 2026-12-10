import * as Native from "@effect/ui-native/Native"
import {
	ALL, allowsConnect, canStart, type CatalogConnector, categoriesOf, ConnectorCardLogic, ConnectorCardMessage, ConnectorCatalogLogic, ConnectorCatalogMessage,
	filterConnectors, isConnected, mayConnect, mayDisconnect, needsReconnect, searchableOf, statusWords,
} from "../Connect.core.ts"
import { labels } from "../locale/labels.ts"
import { connectLabels } from "../locale/en/connect.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { Chip } from "./Chip.ts"
import { EmptyState } from "./EmptyState.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export {
	CatalogConnector, ConnectorCardEvents, ConnectorCardProps, ConnectorCatalogEvents, ConnectorCatalogProps, connectorStatusText, filterConnectors,
} from "../Connect.core.ts"

const { t } = labels(connectLabels)

// Connections on a phone: the browser's cards and catalog (../Connect.core.ts). A card is a row with
// its status, the account and what uses it, and one button; Disconnect asks in place. The catalog
// searches as you type and filters by a row of category chips.
//
//   ConnectorCatalog(h, { props: { label: "Apps", connectors, layout: "row" },
//     onEmit: { RequestedConnect: ({ id }) => Msg.Connected({ id }), RequestedDisconnect: ({ id }) => Msg.Disconnected({ id }) } })

const styles = themed((t) => ({
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	row: { gap: t.space.md, paddingVertical: t.space.lg, paddingHorizontal: t.space.lg, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	head: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
	icon: { width: 32, height: 32, borderRadius: t.corner.control, alignItems: "center", justifyContent: "center", backgroundColor: t.color.raised },
	letter: { ...t.type.control, color: t.color.fg },
	text: { flex: 1, gap: t.space.xxs },
	nameRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	description: { ...t.type.body, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted },
	detail: { ...t.type.meta, color: t.color.faint },
	warn: { color: t.color.warning },
	danger: { color: t.color.danger },
	actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	locked: { ...t.type.meta, color: t.color.faint },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	confirm: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	body: { ...t.type.body, color: t.color.fg },
	catalog: { gap: t.space.md },
	count: { ...t.type.meta, color: t.color.faint },
	list: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, overflow: "hidden" },
	grid: { gap: t.space.md },
	legend: { ...t.type.meta, color: t.color.muted },
} as const))

/** One connector on a phone: what it is, where it stands, and one next step. */
export const ConnectorCard = /* @__PURE__ */ Native.component(ConnectorCardLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const words = statusWords[props.status]
		const busy = props.status === "connecting" || props.status === "disconnecting"
		const confirming = model.confirming && mayDisconnect(props)
		const step = busy ? null
			: props.lockedReason !== undefined && !isConnected(props.status) ? h.text.style(s.locked).children(props.lockedReason)
				: canStart(props.status) && mayConnect(props) ? Button(h, { label: props.connectLabel ?? t(h, "connect.connect"), size: "sm", tone: "accent", onPress: ConnectorCardMessage.ClickedConnect(), testID: `connect-${props.id}` })
					: needsReconnect(props.status) && mayConnect(props) ? Button(h, { label: t(h, "connect.reconnect"), size: "sm", onPress: ConnectorCardMessage.ClickedReconnect(), testID: `reconnect-${props.id}` })
						: isConnected(props.status) && props.requiredReason !== undefined ? h.text.style(s.locked).children(props.requiredReason)
							: mayDisconnect(props) && !confirming ? Button(h, { label: t(h, "connect.disconnect"), size: "sm", emphasis: "ghost", onPress: ConnectorCardMessage.ClickedDisconnect(), testID: `disconnect-${props.id}` })
								: null
		const secondary = props.secondary === undefined ? null
			: props.secondary.href !== undefined ? Chip(h, { label: props.secondary.label, href: props.secondary.href })
				: Button(h, { label: props.secondary.label, size: "sm", emphasis: "ghost", onPress: ConnectorCardMessage.ClickedSecondary() })
		const meta = [props.account, props.owner, props.usedBy].filter((part) => part !== undefined).join(" · ")
		return h.view.style(props.layout === "row" ? s.row : s.card).prop("testID", `connector-${props.id}`).prop("accessibilityState", a11yState({ busy })).children(
			h.view.style(s.head).children(
				h.view.style(s.icon).prop("importantForAccessibility", "no-hide-descendants").children(h.text.style(s.letter).children(props.name.slice(0, 1).toUpperCase())),
				h.view.style(s.text).children(
					h.view.style(s.nameRow).children(
						h.text.style(s.name).prop("role", "heading").children(props.name),
						words !== null && StatusBadge(h, { tone: words.tone, label: props.statusLabel ?? t(h, words.label) }),
					),
					props.description !== undefined && h.text.style(s.description).children(props.description),
					meta !== "" && h.text.style(s.meta).children(meta),
					props.detail !== undefined && h.text
						.style({ ...s.detail, ...(props.status === "expired" || props.status === "limited" ? s.warn : {}), ...(props.status === "failed" ? s.danger : {}) })
						.prop("accessibilityLiveRegion", busy ? "polite" : "none")
						.children(props.detail),
				),
			),
			props.permissions !== undefined && props.permissions.length > 0 &&
				h.view.style(s.chips).prop("accessibilityLabel", t(h, "connect.whatNameCanDo", { name: props.name })).children(...props.permissions.map((p) => Chip(h, { label: p }))),
			props.appliesTo !== undefined && h.view.style({ gap: themeOf(h).space.xs }).children(
				h.text.style(s.legend).children(props.appliesTo.legend),
				...props.appliesTo.options.map((option) => Checkbox(h, {
					key: option.value,
					label: option.lockedReason === undefined ? option.label : `${option.label} · ${option.lockedReason}`,
					checked: option.checked,
					disabled: option.lockedReason !== undefined || !allowsConnect(props),
					onToggle: (checked) => ConnectorCardMessage.ToggledApplies({ value: option.value, checked }),
				})),
			),
			(step !== null || secondary !== null) && h.view.style(s.actions).children(step, secondary),
			confirming && h.view.style(s.confirm).prop("accessibilityLabel", t(h, "connect.disconnectName", { name: props.name })).children(
				h.text.style(s.body).children(t(h, "connect.disconnectNameValueAgents", { name: props.name, value: props.account === undefined ? "" : ` (${props.account})` })),
				props.disconnectWarning !== undefined && h.text.style(s.meta).children(props.disconnectWarning),
				h.view.style(s.actions).children(
					Button(h, { label: t(h, "connect.keepIt"), size: "sm", onPress: ConnectorCardMessage.ClickedKeep() }),
					Button(h, { label: t(h, "connect.disconnect"), size: "sm", tone: "danger", onPress: ConnectorCardMessage.ConfirmedDisconnect(), testID: `confirm-disconnect-${props.id}` }),
				),
			),
		)
	},
})

/** A searchable set of connectors on a phone, as cards or rows. */
export const ConnectorCatalog = /* @__PURE__ */ Native.component(ConnectorCatalogLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const categories = categoriesOf(props.connectors)
		const shown = filterConnectors(props.connectors, model.query, model.category)
		const filtered = model.query.trim() !== "" || model.category !== ALL
		const layout = props.layout ?? "card"
		const card = (connector: CatalogConnector) => {
			const { category: _, ...cardProps } = connector
			return ConnectorCard(h, {
				key: connector.id,
				props: { ...cardProps, layout },
				onEmit: {
					RequestedConnect: () => ConnectorCatalogMessage.ConnectorAsked({ id: connector.id, event: "connect" }),
					RequestedReconnect: () => ConnectorCatalogMessage.ConnectorAsked({ id: connector.id, event: "reconnect" }),
					RequestedDisconnect: () => ConnectorCatalogMessage.ConnectorAsked({ id: connector.id, event: "disconnect" }),
					RequestedSecondary: () => ConnectorCatalogMessage.ConnectorAsked({ id: connector.id, event: "secondary" }),
					RequestedApplies: ({ values }) => ConnectorCatalogMessage.ConnectorApplies({ id: connector.id, values }),
				},
			})
		}
		return h.view.style(s.catalog).prop("accessibilityLabel", props.label).children(
			searchableOf(props) && TextField(h, {
				key: "search",
				label: t(h, "connect.searchLabel", { label: props.label.toLocaleLowerCase() }),
				value: model.query,
				placeholder: props.searchPlaceholder ?? t(h, "connect.nameOrWhatIt"),
				returnKey: "search",
				autoCapitalize: "none",
				onChange: (query) => ConnectorCatalogMessage.UpdatedQuery({ query }),
				testID: "connector-search",
			}),
			searchableOf(props) && categories.length > 1 && h.view.style(s.chips).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "connect.category")).children(
				Chip(h, { label: t(h, "connect.all"), selected: model.category === ALL, onPress: ConnectorCatalogMessage.PickedCategory({ category: ALL }) }).key("all"),
				...categories.map((c) => Chip(h, { label: c, selected: model.category === c, onPress: ConnectorCatalogMessage.PickedCategory({ category: c }) }).key(c)),
			),
			searchableOf(props) && filtered && h.text.style(s.count).prop("accessibilityLiveRegion", "polite").children(t(h, "connect.lengthOfLengthShown", { length: shown.length, length2: props.connectors.length })),
			shown.length === 0
				? EmptyState(h, {
					title: filtered ? t(h, "connect.nothingMatches") : (props.emptyTitle ?? t(h, "connect.nothingToConnectYet")),
					...(filtered ? { hint: t(h, "connect.tryAnotherNameOr"), actions: Button(h, { label: t(h, "connect.clearFilters"), size: "sm", onPress: ConnectorCatalogMessage.ClearedFilters() }) }
						: props.emptyHint === undefined ? {} : { hint: props.emptyHint }),
				})
				: h.view.style(layout === "row" ? s.list : s.grid).children(...shown.map(card)),
		)
	},
})
