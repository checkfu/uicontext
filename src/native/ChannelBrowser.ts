import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { ChannelBrowserLogic, ChannelBrowserMessage, type ChannelFilter, inFlight, refusal, shownChannels } from "../ChannelBrowser.core.ts"
import { countLabel, labels } from "../locale/labels.ts"
import { channelBrowserLabels } from "../locale/en/channelBrowser.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

const { t } = labels(channelBrowserLabels)

// The channel browser on a phone: the browser's rules (../ChannelBrowser.core.ts) as a search field,
// a filter, and a row per channel a thumb can hit. A tap on the row opens the channel; Join or Leave
// sits at its end.

const styles = themed((t) => ({
	root: { gap: t.space.md },
	bar: { gap: t.space.sm },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.sm, borderBottomWidth: 1, borderColor: t.color.line },
	pending: { opacity: 0.6 },
	pressable: { flex: 1, minWidth: 0, gap: t.space.xxs },
	pressed: { opacity: t.state.pressed },
	nameRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minWidth: 0 },
	hash: { ...t.type.body, color: t.color.muted, width: 14, textAlign: "center" },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold, flexShrink: 1 },
	meta: { ...t.type.meta, color: t.color.faint },
	joined: { ...t.type.meta, color: t.color.success, fontWeight: t.weight.medium },
	empty: { ...t.type.body, color: t.color.muted, paddingVertical: t.space.lg },
	alert: { ...t.type.meta, color: t.color.danger },
} as const))

export const ChannelBrowser = Native.component(ChannelBrowserLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const channels = shownChannels(props, model)
		const busy = inFlight(props, model) !== null
		const refused = refusal(props, model)
		const query = model.query.trim().replace(/^#/u, "")
		return h.view.style(s.root).prop("testID", `channel-browser-${props.id}`).children(
			h.view.style(s.bar).children(
				TextField(h, {
					label: t(h, "channelBrowser.search"),
					value: model.query,
					onChange: (query) => ChannelBrowserMessage.UpdatedQuery({ query }),
					autoCapitalize: "none",
					returnKey: "search",
					testID: `channel-browser-${props.id}-search`,
				}),
				SegmentedControl(h, {
					label: t(h, "channelBrowser.show"),
					size: "sm",
					fullWidth: true,
					value: model.filter,
					options: [
						{ value: "all", label: t(h, "channelBrowser.all") },
						{ value: "joined", label: t(h, "channelBrowser.joined") },
						{ value: "other", label: t(h, "channelBrowser.notJoined") },
						...(props.channels.some((c) => c.archived === true) || model.filter === "archived" ? [{ value: "archived", label: t(h, "channelBrowser.archived") }] : []),
					],
					onChange: (filter) => ChannelBrowserMessage.PickedFilter({ filter: filter as ChannelFilter }),
				}),
				props.can.includes("create") && Button(h, { label: t(h, "channelBrowser.create"), size: "sm", emphasis: "outline", onPress: ChannelBrowserMessage.ClickedCreate() }),
			),
			refused !== null && h.text.style(s.alert).prop("role", "alert").children(refused.reason),
			channels.length === 0
				? h.view.children(
					h.text.style(s.empty).children(query === "" ? t(h, "channelBrowser.none") : t(h, "channelBrowser.noMatch", { query })),
					query !== "" && props.can.includes("create") && Button(h, { label: t(h, "channelBrowser.createNamed", { name: query }), size: "sm", emphasis: "outline", onPress: ChannelBrowserMessage.ClickedCreate() }),
				)
				: h.view.prop("accessibilityLabel", t(h, "channelBrowser.channels")).children(
					...channels.map((c) =>
						h.view.key(c.id).style({ ...s.row, ...(c.pending === true ? s.pending : {}) }).children(
							Pressable(h, { onPress: ChannelBrowserMessage.ClickedOpen({ channel: c.id }), props: { ...pressFeedback(s.pressed) } })
								.style(s.pressable)
								.prop("role", "link")
								.prop("accessibilityLabel", [`${c.private === true ? t(h, "channelBrowser.private") : "#"}${c.private === true ? " " : ""}${c.name}`, c.archived === true ? t(h, "channelBrowser.archived") : c.joined ? t(h, "channelBrowser.joined") : undefined, countLabel(h, c.members, "member"), c.topic === "" ? undefined : c.topic].filter((x) => x !== undefined).join(", "))
								.prop("testID", `channel-${c.id}`)
								.children(
									h.view.style(s.nameRow).children(
										c.private === true ? Icon(h, "lock", { size: 14, color: themeOf(h).color.muted }) : h.text.style(s.hash).children("#"),
										h.text.style(s.name).prop("numberOfLines", 1).children(c.name),
									),
									h.text.style(s.meta).prop("numberOfLines", 1).children(
										c.archived === true ? `${t(h, "channelBrowser.archived")} · ` : c.joined && h.text.style(s.joined).children(`${t(h, "channelBrowser.joined")} · `),
										countLabel(h, c.members, "member"),
										c.topic !== undefined && c.topic !== "" ? ` · ${c.topic}` : "",
									),
								),
							c.archived === true ? null
							: c.joined
								? props.can.includes("leave") && c.stays === undefined &&
									Button(h, { label: t(h, "channelBrowser.leave"), size: "sm", emphasis: "ghost", disabled: busy, onPress: ChannelBrowserMessage.ClickedLeave({ channel: c.id }) })
								: props.can.includes("join") &&
									Button(h, { label: t(h, "channelBrowser.join"), size: "sm", emphasis: "outline", disabled: busy, onPress: ChannelBrowserMessage.ClickedJoin({ channel: c.id }) }),
						)),
				),
		)
	},
})
