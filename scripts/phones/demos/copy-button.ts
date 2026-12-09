import { CopyButton } from "../../../src/native/CopyButton.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { padded, press } from "../demo.ts"

// pressed, so it shows the moment after a copy
export default padded(
	(h) =>
		h.view.style({ flexDirection: "row", alignItems: "center", gap: 12 }).children(
			h.text.style({ flex: 1, color: themeOf(h).color.muted }).prop("numberOfLines", 1).prop("selectable", true).children("acme.app/invite/7Fq2"),
			CopyButton(h, { props: { value: "https://acme.app/invite/7Fq2", label: "Copy", accessibleName: "Copy invite link" } }),
		),
	press("Copy invite link"),
)
