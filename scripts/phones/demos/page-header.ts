import { PageHeader } from "../../../src/native/PageHeader.ts"
import { Button } from "../../../src/native/Button.ts"
import { noop, screen } from "../demo.ts"

export default screen((h) => PageHeader(h, {
	title: "Checkout redesign",
	description: "Owned by Design",
	back: { label: "Projects", onPress: noop },
	metadata: h.text.children("12 issues"),
	actions: Button(h, { label: "Share", onPress: noop }),
}))
