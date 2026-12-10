import { SettingCard } from "../../../src/native/SettingCard.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => SettingCard(h, {
		key: "cleanup", title: "Delete branches after merge", description: "A merged pull request takes its branch with it.",
		control: { _tag: "Switch", on: s.get("cleanup", false) }, save: s.get("cleanup", false) ? { _tag: "Saved" } : { _tag: "Idle" },
		onChange: s.set("cleanup"), openSettings: s.set("opened")(true),
	}),
	(h, s) => SettingCard(h, {
		key: "review", title: "Reviews before merge", description: "How many people approve a pull request before it can merge.",
		control: { _tag: "Choice", value: s.get("review", "one"), options: [{ value: "none", label: "None" }, { value: "one", label: "One" }, { value: "two", label: "Two" }] },
		onChange: s.set("review"),
	}),
	(h, s) => SettingCard(h, {
		key: "spend", title: "Spend limit", control: { _tag: "Choice", value: "200", options: [{ value: "200", label: "$200 a month" }] },
		locked: "Only owners change this.", onChange: s.set("spend"),
	}),
)
