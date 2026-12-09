import { Suggest } from "../../../src/native/Suggest.ts"
import { padded } from "../demo.ts"

export default padded((h) => h.view.style({ gap: 16 }).children(
	Suggest(h, { key: "assignee", props: { id: "s1", field: "Assignee", value: { value: "priya", label: "Priya Das", glyph: { _tag: "Person", id: "priya", name: "Priya Das", agent: false } }, status: "pending", reason: "Priya fixed the last three checkout bugs.", source: "Triage" } }),
	Suggest(h, { key: "label", props: { id: "s2", field: "Label", value: { value: "bug", label: "Bug" }, status: "auto-applied", source: "Triage" } }),
	Suggest(h, { key: "duplicate", props: { id: "s3", field: "Duplicate of", value: { value: "WEB-31", label: "WEB-31" }, status: "pending", layout: "card", title: "Looks like a duplicate of WEB-31", reason: "Same steps, same browser, filed a day apart.", acceptLabel: "Mark as duplicate" } }),
))
