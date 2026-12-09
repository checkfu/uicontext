import { Separator } from "../../../src/native/Separator.ts"
import { screen } from "../demo.ts"

export default screen(
	(h) => h.text.children("Above"),
	(h) => Separator(h),
	(h) => h.text.children("Below"),
	(h) => Separator(h, { label: "New", tone: "accent" }),
)
