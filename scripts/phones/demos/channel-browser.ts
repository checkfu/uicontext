import { ChannelBrowser } from "../../../src/native/ChannelBrowser.ts"
import { padded } from "../demo.ts"

export default padded((h) => ChannelBrowser(h, {
	props: {
		id: "browse",
		can: ["join", "leave", "create"],
		channels: [
			{ id: "general", name: "general", topic: "Company-wide news and questions.", members: 58, joined: true, stays: "Everyone is in #general." },
			{ id: "data-science", name: "data-science", topic: "Models, notebooks and the numbers behind them.", members: 19, joined: false },
			{ id: "book-club", name: "book-club", topic: "One book a month.", members: 8, joined: false },
			{ id: "design-crit", name: "design-crit", topic: "Post work in progress.", members: 14, joined: true },
		],
	},
}))
