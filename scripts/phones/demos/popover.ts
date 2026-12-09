import { Button } from "../../../src/native/Button.ts"
import { Popover } from "../../../src/native/Popover.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => Button(h, { label: "Share", onPress: s.to("open", true) }),
	(h, s) => Popover(h, { id: "share", open: s.get("open", true), label: "Share", onOpenChange: s.set("open"), children: [h.text.children("Anyone with the link can view.")] }),
)
