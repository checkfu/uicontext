import type { SettingItem } from "../../../src/SettingList.core.ts"
import { SettingList } from "../../../src/native/SettingList.ts"
import { padded } from "../demo.ts"

const settings: ReadonlyArray<SettingItem> = [
	{ id: "digest", label: "Weekly digest", description: "A summary every Monday", on: true },
	{ id: "mentions", label: "Mentions", description: "When someone mentions you", on: false },
	{ id: "lang", label: "Language", options: [{ value: "en", label: "English" }, { value: "de", label: "German" }], value: "en" },
	{ id: "sso", label: "Single sign-on", on: true, readOnly: "Only the Owner can change this." },
]

export default padded((h) => SettingList(h, { props: { label: "Email", items: settings } }))
