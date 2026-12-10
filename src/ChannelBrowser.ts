import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button } from "./Button.ts"
import {
	type ChannelBrowserModel,
	ChannelBrowserLogic,
	ChannelBrowserMessage,
	type ChannelBrowserProps,
	inFlight,
	refusal,
	shownChannels,
	type ChannelFilter,
} from "./ChannelBrowser.core.ts"
import { Input } from "./FormControls.ts"
import { iconPaths } from "./icons/paths.ts"
import { countLabel, labels } from "./Locale.ts"
import { channelBrowserLabels } from "./locale/en/channelBrowser.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { liveRegion, sx, visuallyHidden } from "./Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "./tokens.stylex.ts"

const { t } = labels(channelBrowserLabels)

// Every channel the reader may see, to find one and join it: a search field, All / Joined / Not
// joined, a sort, then a row per channel with its topic and size, and Join or Leave. A row's name
// opens the channel. The rules are ./ChannelBrowser.core.ts, shared with native; this file draws them
// in the browser and adds the agent contract.
//
//   ChannelBrowser(h, {
//     props: { id: "browse-channels", channels, can: ["join", "leave", "create"], outcome },
//     onEmit: { RequestedJoin: ..., RequestedLeave: ..., RequestedOpen: ({ channel }) => ..., RequestedCreate: ({ name }) => ... },
//   })

export { BrowsedChannel, ChannelBrowserEvents, ChannelBrowserProps } from "./ChannelBrowser.core.ts"

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minWidth: 0 },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	search: { flexGrow: 1, flexBasis: 220, minWidth: 0 },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	row: {
		display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", columnGap: space.md,
		paddingBlock: space.sm, paddingInline: space.xs,
		borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line,
		transitionProperty: "opacity", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	pending: { opacity: 0.6 },
	main: { position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xxs, minWidth: 0 },
	open: {
		display: "inline-flex", alignItems: "center", gap: space.xs, justifySelf: "start", maxWidth: "100%",
		padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit",
		fontSize: font.sm, fontWeight: weight.semibold, cursor: "pointer", textAlign: "start", borderRadius: corner.tag,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		// the name is one short line: a tap anywhere on the channel's text, to the row's edges, opens it
		"::before": { content: '""', position: "absolute", insetInline: 0, insetBlock: `calc(-1 * ${space.sm})` },
	},
	name: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	mark: { flexShrink: 0, color: color.faint },
	// one line: what you are in and how many, then the topic cut to fit
	meta: { display: "flex", gap: space.sm, color: color.faint, fontSize: font.xs, minWidth: 0 },
	fact: { flexShrink: 0, whiteSpace: "nowrap" },
	joined: { color: color.success, fontWeight: weight.medium },
	topic: { flexGrow: 1, flexShrink: 1, flexBasis: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	empty: { display: "grid", justifyItems: "start", gap: space.sm, margin: 0, paddingBlock: space.lg, color: color.muted, fontSize: font.sm },
	alert: { margin: 0, color: color.danger, fontSize: font.sm },
})

const BrowserAgent = /* @__PURE__ */ Agent.contract({
	component: "ChannelBrowser",
	message: ChannelBrowserMessage,
	id: (props: ChannelBrowserProps) => `channel-browser:${props.id}`,
	label: () => "Channel browser",
	snapshot: {
		schema: Schema.Struct({ channels: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, joined: Schema.Boolean, members: Schema.Number })) }),
		from: (model: ChannelBrowserModel, props: ChannelBrowserProps) => ({ channels: shownChannels(props, model).map(({ id, name, joined, members }) => ({ id, name, joined, members })) }),
	},
	actions: {
		UpdatedQuery: { description: "Search the channels by name or topic" },
		ClickedJoin: {
			description: "Join a channel, by its id",
			enabled: (model, props) => props.can.includes("join") && inFlight(props, model) === null,
			check: (_model, props, m: { readonly channel: string }) => {
				const c = props.channels.find((x) => x.id === m.channel)
				return c === undefined ? `There's no channel ${m.channel}.` : c.joined ? `You're already in #${c.name}.` : undefined
			},
		},
		ClickedLeave: {
			description: "Leave a channel, by its id",
			enabled: (model, props) => props.can.includes("leave") && inFlight(props, model) === null,
			consequential: () => true,
			check: (_model, props, m: { readonly channel: string }) => {
				const c = props.channels.find((x) => x.id === m.channel)
				return c === undefined ? `There's no channel ${m.channel}.` : !c.joined ? `You're not in #${c.name}.` : c.stays
			},
		},
		ClickedOpen: { description: "Open a channel, by its id" },
	},
})

const Mark = <M>(h: Html.H<M>, isPrivate: boolean) =>
	isPrivate
		? h.svg.attrs({ width: "13", height: "13", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "aria-hidden": "true", ...sx(styles.mark) })
			.children(h.path.attrs({ d: "M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v6.5h-9Z" }))
		: h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children("#")

const SearchIcon = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "aria-hidden": "true" })
		.children(h.path.attrs({ d: iconPaths.search }))

export const ChannelBrowser = /* @__PURE__ */ Html.component(ChannelBrowserLogic).make({
	subscriptions: ($) => [BrowserAgent($)],
	view: (h, model) => {
		const props = h.props
		const channels = shownChannels(props, model)
		const busy = inFlight(props, model) !== null
		const refused = refusal(props, model)
		const query = model.query.trim().replace(/^#/u, "")
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.bar)).children(
				h.div.attrs(sx(styles.search)).children(
					Input(h).attrs({ type: "search", "aria-label": t(h, "channelBrowser.search"), placeholder: t(h, "channelBrowser.search"), autocomplete: "off", spellcheck: "false" })
						.value(model.query)
						.on("input", ({ value }) => ChannelBrowserMessage.UpdatedQuery({ query: value })),
				),
				SegmentedControl(h, {
					key: "filter",
					label: t(h, "channelBrowser.show"),
					size: "sm",
					value: model.filter,
					options: [
						{ value: "all", label: t(h, "channelBrowser.all") },
						{ value: "joined", label: t(h, "channelBrowser.joined") },
						{ value: "other", label: t(h, "channelBrowser.notJoined") },
						...(props.channels.some((c) => c.archived === true) || model.filter === "archived" ? [{ value: "archived", label: t(h, "channelBrowser.archived") }] : []),
					],
					onChange: (filter) => ChannelBrowserMessage.PickedFilter({ filter: filter as ChannelFilter }),
				}),
				SegmentedControl(h, {
					key: "sort",
					label: t(h, "channelBrowser.sort"),
					size: "sm",
					value: model.sort,
					options: [{ value: "name", label: t(h, "channelBrowser.name") }, { value: "members", label: t(h, "channelBrowser.mostMembers") }],
					onChange: (sort) => ChannelBrowserMessage.PickedSort({ sort: sort as "name" | "members" }),
				}),
				props.can.includes("create") && Button(h, { size: "sm", emphasis: "outline" }).on("click", ChannelBrowserMessage.ClickedCreate()).children(t(h, "channelBrowser.create")),
			),
			refused !== null && h.p.attrs({ role: "alert", ...sx(styles.alert) }).children(refused.reason),
			// in the page while empty, so the first "no match" is announced too
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children(
				channels.length === 0 ? query === "" ? t(h, "channelBrowser.none") : t(h, "channelBrowser.noMatch", { query }) : null,
			),
			channels.length === 0
				? query !== "" && props.can.includes("create") && Button(h, { size: "sm", emphasis: "outline" }).on("click", ChannelBrowserMessage.ClickedCreate()).children(t(h, "channelBrowser.createNamed", { name: query }))
				: h.ul.attrs({ "aria-label": t(h, "channelBrowser.channels"), ...sx(styles.list) }).children(
					...channels.map((c) =>
						h.li.key(c.id).attrs({ "aria-busy": c.pending === true ? "true" : undefined, ...sx(styles.row, c.pending === true && styles.pending) }).children(
							h.div.attrs(sx(styles.main)).children(
								h.button.attrs({ type: "button", ...sx(styles.open) }).on("click", ChannelBrowserMessage.ClickedOpen({ channel: c.id })).children(
									Mark(h, c.private === true),
									h.span.attrs({ title: c.name, ...sx(styles.name) }).children(c.name),
									c.private === true && h.span.attrs(sx(visuallyHidden)).children(` (${t(h, "channelBrowser.private")})`),
								),
								h.div.attrs(sx(styles.meta)).children(
									c.archived === true ? h.span.attrs(sx(styles.fact)).children(t(h, "channelBrowser.archived"))
										: c.joined && h.span.attrs(sx(styles.fact, styles.joined)).children(t(h, "channelBrowser.joined")),
									h.span.attrs(sx(styles.fact)).children(countLabel(h, c.members, "member")),
									c.topic !== undefined && c.topic !== "" && h.span.attrs({ title: c.topic, ...sx(styles.topic) }).children(c.topic),
								),
							),
							c.archived === true ? null
							: c.joined
								? props.can.includes("leave") && c.stays === undefined && Button(h, { size: "sm", emphasis: "ghost" })
									.attrs({ "aria-label": t(h, "channelBrowser.leaveName", { name: c.name }) })
									.disabled(busy)
									.on("click", ChannelBrowserMessage.ClickedLeave({ channel: c.id }))
									.children(t(h, "channelBrowser.leave"))
								: props.can.includes("join") && Button(h, { size: "sm", emphasis: "outline" })
									.attrs({ "aria-label": t(h, "channelBrowser.joinName", { name: c.name }) })
									.disabled(busy)
									.on("click", ChannelBrowserMessage.ClickedJoin({ channel: c.id }))
									.children(t(h, "channelBrowser.join")),
						)),
				),
		)
	},
})
