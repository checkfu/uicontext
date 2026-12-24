import type { Html } from "effect/ui/html"
import { SplitButton } from "../../../../src/ButtonGroup.ts"

export const PublishButton = <M>(h: Html.H<M>, onPublish: M, onSelect: (value: string) => M) =>
	SplitButton(h, {
		label: "Publish",
		tone: "primary",
		onPress: onPublish,
		menuLabel: "More ways to publish",
		entries: [
			{ _tag: "Item", value: "schedule", label: "Schedule…" },
			{ _tag: "Item", value: "draft", label: "Save as draft" },
		],
		onSelect,
	})
