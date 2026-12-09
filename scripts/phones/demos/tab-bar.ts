import { AppShell } from "../../../src/native/AppShell.ts"
import { PageHeader } from "../../../src/native/PageHeader.ts"
import { TabBar } from "../../../src/native/TabBar.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { rows, scene, styles, tabItems } from "../demo.ts"

// in an AppShell, which keeps the bar clear of the home indicator
export default scene((h, s) => {
	const current = s.get("tab", "activity")
	const title = tabItems.find((item) => item.id === current)?.label ?? "Home"
	return AppShell(h, {
		mainLabel: title,
		header: PageHeader(h, { title, density: "compact" }),
		main: h.view.style(styles(themeOf(h)).body).children(...rows(h, ...(current === "home" ? ["Design review", "Launch plan", "Standup"] : current === "activity" ? ["Ada mentioned you", "Ben replied", "Cy mentioned you"] : ["Profile", "Settings"]))),
		tabs: TabBar(h, { current, items: tabItems, onPress: s.set("tab") }),
	})
})
