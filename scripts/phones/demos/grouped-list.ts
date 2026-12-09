import { GroupedList, GroupedRow, GroupedSection } from "../../../src/native/GroupedList.ts"
import { Switch } from "../../../src/native/Switch.ts"
import { noop, scene } from "../demo.ts"

export default scene((h, s) => GroupedList(h, {
	page: { title: "Settings", scroll: "demo:grouped-list", ground: "grouped" },
	children: [
		GroupedSection(h, { key: "account", title: "Account", icons: true, rows: [
			GroupedRow(h, { key: "name", icon: "person", label: "Name", value: "Ada Park" }),
			GroupedRow(h, { key: "email", icon: "mail", label: "Email", value: "ada@northstar.dev" }),
			GroupedRow(h, { key: "alerts", icon: "bell", label: "Notifications", value: "Mentions", onPress: noop }),
		] }),
		GroupedSection(h, { key: "digest", title: "Email", note: "Sent every Monday at 9am.", rows: [
			GroupedRow(h, { key: "digest", label: "Weekly digest", end: Switch(h, { checked: s.get("digest", true), ariaLabel: "Weekly digest", onToggle: s.set("digest") }) }),
		] }),
		GroupedSection(h, { key: "out", rows: [GroupedRow(h, { key: "out", label: "Sign out", tone: "danger", role: "button", onPress: noop })] }),
	],
}))
