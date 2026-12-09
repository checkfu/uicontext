import { ContextMenu } from "../../../src/native/ContextMenu.ts"
import { entries, none, padded } from "../demo.ts"

export default padded((h, s) =>
	ContextMenu(h, {
		state: s.get("menu", { open: true, target: "website", submenu: null }),
		title: "Website",
		entries,
		onStateChange: s.set("menu"),
		onSelect: none,
		view: (area) => [area(h.view.style({ padding: 12 }).children(h.text.children("Website")), "website")],
	}))
