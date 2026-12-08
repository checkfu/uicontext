import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type BrowsedChannel, ChannelBrowser } from "../../../../src/ChannelBrowser.ts"
import { sx } from "../../../../src/Sx.ts"
import { longTitle } from "../_shared/worst-data.ts"

const styles = stylex.create({ frame: { inlineSize: "min(100%, 22rem)" } })

// a narrow column: a name with no break, a long topic, Arabic and Japanese names, 120,000 members,
// a channel that can't be left, and 40 more
const channels: ReadonlyArray<BrowsedChannel> = [
	{ id: "long", name: "customer-success-emea-enterprise-renewals-and-expansions-2027", topic: longTitle, members: 41, joined: true },
	{ id: "everyone", name: "everyone", topic: "The whole company.", members: 120_000, joined: true, stays: "Everyone is in #everyone." },
	{ id: "ar", name: "فريق-الدعم", topic: "قناة فريق الدعم في الرياض", members: 12, joined: false },
	{ id: "ja", name: "東京オフィス", topic: "東京オフィスの連絡", members: 33, joined: false, private: true },
	{ id: "empty-topic", name: "x", members: 1, joined: false },
	...Array.from({ length: 40 }, (_, i): BrowsedChannel => ({ id: `team-${i}`, name: `team-${String(i).padStart(2, "0")}`, topic: "A team channel.", members: (i * 7) % 50 + 2, joined: i % 3 === 0 })),
]

export const ChannelBrowserWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		ChannelBrowser(h, { props: { id: "worst", channels, can: ["join", "leave", "create"] }, onEmit: { RequestedJoin: () => undefined, RequestedLeave: () => undefined, RequestedOpen: () => undefined, RequestedCreate: () => undefined } }),
	)

export const example = { title: "Worst case" }
