import { Button } from "../../../src/native/Button.ts"
import { ConfirmDialog } from "../../../src/native/Dialog.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => Button(h, { label: "Delete project", tone: "danger", onPress: s.to("open", true) }),
	(h, s) => ConfirmDialog(h, { open: s.get("open", true), title: "Delete Website?", description: "This can't be undone.", confirmLabel: "Delete project", onCancel: s.to("open", false), onConfirm: s.to("open", false) }),
)
