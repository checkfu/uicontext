import { BarList } from "../../../src/native/BarList.ts"
import { noop, screen } from "../demo.ts"

export default screen((h) =>
	BarList(h, {
		label: "Top pages",
		headings: ["Page", "Views"],
		share: true,
		items: [
			{ id: "home", label: "/", value: 18240 },
			{ id: "pricing", label: "/pricing", value: 9120 },
			{ id: "docs", label: "/docs/getting-started", value: 6410 },
			{ id: "blog", label: "/blog/annual-plans", value: 2380 },
			{ id: "changelog", label: "/changelog", value: 940 },
		],
		locale: "en-US",
		onSelect: () => noop,
	}))
