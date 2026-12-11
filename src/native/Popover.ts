import type * as Native from "@effect/ui-native/Native"
import { Sheet } from "./Sheet.ts"

// Popover on a phone: there's no room beside a trigger, so its content opens in a sheet from the
// bottom. Back, a press on the dimmed screen and the close button ask to close. The caller keeps
// `open`, and opens it from its own button:
//
//   Button(h, { label: "Share", onPress: Msg.ChangedShare({ open: true }) })
//   Popover(h, { id: "share", open: model.sharing, label: "Share", onOpenChange: (open) => Msg.ChangedShare({ open }), children: [...] })

export interface PopoverOptions<M, R = never> {
	/** The popover's id: names it among others in the same view. */
	readonly id: string
	/** Whether it shows. The caller keeps it and follows `onOpenChange`. */
	readonly open: boolean
	/** a request to close (Back, a press outside, the close button); the Model follows */
	readonly onOpenChange: (open: boolean) => M
	/** The sheet's heading and accessible name; none for content with its own heading. */
	readonly label?: string | undefined
	/** What the popover holds. */
	readonly children: Native.NoTextInput<M, R>
}

export const Popover = <M, R = never>(h: Native.H<M>, options: PopoverOptions<M, R>) =>
	Sheet(h, {
		key: `popover:${options.id}`,
		open: options.open,
		title: options.label ?? "",
		onOpenChange: options.onOpenChange,
		children: options.children,
	})
