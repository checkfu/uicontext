import { Button } from "../../../src/native/Button.ts"
import { Icon } from "../../../src/native/Icon.ts"
import { noop, row, screen } from "../demo.ts"

export default screen(
	row(
		(h) => Button(h, { label: "Save", tone: "accent", onPress: noop }),
		(h) => Button(h, { label: "Cancel", onPress: noop }),
		(h) => Button(h, { label: "Details", emphasis: "ghost", onPress: noop }),
	),
	row(
		(h) => Button(h, { label: "Approve", tone: "success", emphasis: "soft", onPress: noop }),
		(h) => Button(h, { label: "Learn more", tone: "info", emphasis: "outline", onPress: noop }),
		(h) => Button(h, { label: "Delete", tone: "danger", onPress: noop }),
	),
	row((h) => Button(h, { label: "Add", iconOnly: true, icon: Icon(h, "plus"), onPress: noop }), (h) => Button(h, { label: "Off", disabled: true, onPress: noop })),
)
