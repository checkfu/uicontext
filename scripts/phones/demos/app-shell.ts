import { AppShell } from "../../../src/native/AppShell.ts"
import { PageHeader } from "../../../src/native/PageHeader.ts"
import { TabBar } from "../../../src/native/TabBar.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { rows, scene, styles, tabItems } from "../demo.ts"

export default scene((h, s) => {
	const current = s.get("tab", "home")
	const title = tabItems.find((item) => item.id === current)?.label ?? "Home"
	return AppShell(h, {
		mainLabel: title,
		header: PageHeader(h, { title, density: "compact" }),
		main: h.view.style(styles(themeOf(h)).body).children(...rows(h, ...(current === "home" ? ["Review the draft", "Standup notes", "Invoice 1042"] : current === "activity" ? ["Ada mentioned you", "Ben replied", "Cy reacted"] : ["Profile", "Settings"]))),
		tabs: TabBar(h, { current, items: tabItems, onPress: s.set("tab") }),
	})
})
