import { PageOutline } from "../../../src/native/PageOutline.ts"
import { padded } from "../demo.ts"

export default padded((h) => PageOutline(h, {
	props: {
		label: "Jump to a section",
		sections: [{ id: "why", label: "Why now" }, { id: "scope", label: "Scope" }, { id: "out", label: "Left out", level: 2 }, { id: "plan", label: "Plan" }, { id: "risks", label: "Risks" }],
	},
}))
