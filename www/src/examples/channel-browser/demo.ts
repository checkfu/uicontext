import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { BrowsedChannel, ChannelBrowser } from "../../../../src/ChannelBrowser.ts"
import { accepted, Outcome, refused } from "../../../../src/domain/Outcome.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Browse channels",
	description: "Search, show the ones you're in or the rest, and join or leave. #general can't be left, and #exec-offsite refuses a join.",
}

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 40rem)" },
	said: { margin: 0, color: color.muted, fontSize: font.sm },
})

const Message = UiSchema.TaggedEnum({
	Joined: { request: Schema.String, channel: Schema.String, on: Schema.Boolean },
	Opened: { channel: Schema.String },
	AskedCreate: { name: Schema.String },
})

const channels: ReadonlyArray<BrowsedChannel> = [
	{ id: "general", name: "general", topic: "Company-wide news and questions.", members: 58, joined: true, stays: "Everyone is in #general." },
	{ id: "design-crit", name: "design-crit", topic: "Post work in progress. Be kind, be specific.", members: 14, joined: true },
	{ id: "data-science", name: "data-science", topic: "Models, notebooks and the numbers behind them.", members: 19, joined: false },
	{ id: "book-club", name: "book-club", topic: "One book a month. Spoilers in threads.", members: 8, joined: false },
	{ id: "exec-offsite", name: "exec-offsite", topic: "Planning the spring offsite.", members: 6, joined: false, private: true },
	{ id: "support-escalations", name: "support-escalations", topic: "Tickets that need an engineer today.", members: 27, joined: false },
]

export const ChannelBrowserDemo = Html.component({
	name: "ChannelBrowserDemo",
	model: Schema.Struct({ channels: Schema.Array(BrowsedChannel), outcome: Schema.NullOr(Outcome), said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ channels, outcome: null, said: "" }),
	update: {
		Joined: ($, { request, channel, on }) =>
			channel === "exec-offsite"
				? $.evolve({ outcome: refused(request, "Only invited people can join #exec-offsite.") })
				: $.evolve({
					channels: (all) => all.map((c) => (c.id === channel ? { ...c, joined: on, members: c.members + (on ? 1 : -1) } : c)),
					outcome: accepted(request),
				}),
		Opened: ($, { channel }) => $.evolve({ said: `Opened #${channel}.` }),
		AskedCreate: ($, { name }) => $.evolve({ said: name === "" ? "Asked for a new channel." : `Asked for a new channel called #${name}.` }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			ChannelBrowser(h, {
				props: { id: "demo", channels: model.channels, can: ["join", "leave", "create"], outcome: model.outcome },
				onEmit: {
					RequestedJoin: ({ request, channel }) => Message.Joined({ request, channel, on: true }),
					RequestedLeave: ({ request, channel }) => Message.Joined({ request, channel, on: false }),
					RequestedOpen: ({ channel }) => Message.Opened({ channel }),
					RequestedCreate: ({ name }) => Message.AskedCreate({ name }),
				},
			}),
			h.p.attrs({ role: "status", ...sx(styles.said) }).children(model.said),
		),
})
