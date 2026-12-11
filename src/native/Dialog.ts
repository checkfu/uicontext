import { Modal } from "@effect/ui-native/kit/Modal"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { dialogLabels } from "../locale/en/dialog.ts"
import { Button } from "./Button.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf } from "./Theme.ts"

const { t } = labels(dialogLabels)

// Dialog on a phone: a window centered over the screen, in a native modal. The screen behind is
// dimmed and takes no presses; Back on Android and a press on the dimmed screen ask to close, except
// for an alert, which waits for an answer from its buttons. The caller owns `open`.
//
//   Dialog(h, { open: model.renaming, title: "Rename project", onOpenChange: () => Msg.ClosedRename(),
//     children: [TextField(h, {...})], footer: [Button(h, {...}), Button(h, {...})] })

export interface DialogOptions<M, R = never> {
	/** names the dialog among others in the same view */
	readonly key?: string | undefined
	/** whether the dialog shows; the caller keeps it */
	readonly open: boolean
	/** a request to close (Back, a press on the dimmed screen): the Model decides */
	readonly onOpenChange: (open: boolean) => M | undefined
	/** the heading, which names the dialog */
	readonly title: string
	/** shows the title to screen readers only, for a dialog whose content speaks for itself */
	readonly hideTitle?: boolean | undefined
	/** a sentence under the title */
	readonly description?: string | undefined
	/** an alert: it waits for an answer from its buttons, so a press outside doesn't close it */
	readonly alert?: boolean | undefined
	/** The dialog's width; `md` by default. */
	readonly size?: "sm" | "md" | "lg" | undefined
	/** shows and leaves at once, without fading */
	readonly instant?: boolean | undefined
	/** the body */
	readonly children?: Native.NoTextInput<M, R> | undefined
	/** actions at the bottom: secondary first, the primary action last */
	readonly footer?: Native.NoTextInput<M, R> | undefined
}

const widths = { sm: 360, md: 480, lg: 640 } as const

const styles = themed((t) => ({
	frame: { flex: 1, alignItems: "center", justifyContent: "center", padding: t.space.xl },
	scrim: { position: "absolute", inset: 0, backgroundColor: t.color.scrim },
	panel: {
		width: "100%",
		maxHeight: "85%",
		backgroundColor: t.color.overlay,
		borderRadius: t.corner.modal,
		borderCurve: "continuous",
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		...t.shadow.modal,
	},
	header: { gap: t.space.xs, paddingHorizontal: t.space.xl, paddingTop: t.space.xl, paddingBottom: t.space.md },
	title: { ...t.type.section, color: t.color.fg },
	description: { ...t.type.body, color: t.color.muted },
	scroll: { flexGrow: 0, flexShrink: 1 },
	body: { paddingHorizontal: t.space.xl, paddingBottom: t.space.lg, gap: t.space.lg },
	footer: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: t.space.md, paddingHorizontal: t.space.xl, paddingTop: t.space.sm, paddingBottom: t.space.xl },
	hidden: { position: "absolute", width: 1, height: 1, opacity: 0 },
} as const))

export const Dialog = <M, R = never>(h: Native.H<M>, options: DialogOptions<M, R>) => {
	if (!options.open) return null
	const s = styles(themeOf(h))
	const close = options.alert === true ? undefined : options.onOpenChange(false)
	const scrim = Pressable(h, close === undefined ? {} : { onPress: close })
		.style(s.scrim)
		.prop("importantForAccessibility", "no")
	const panel = h.view
		.style({ ...s.panel, maxWidth: widths[options.size ?? "md"] })
		.prop("accessibilityViewIsModal", true)
		.prop("role", options.alert === true ? "alert" : undefined)
		.prop("accessibilityLabel", options.title)
		.children(
			h.view.style(options.hideTitle === true ? s.hidden : s.header).children(
				h.text.style(s.title).prop("role", "heading").children(options.title),
				options.description !== undefined && h.text.style(s.description).children(options.description),
			),
			options.children !== undefined &&
				h.scroll.style(s.scroll).keyboardShouldPersistTaps("handled").contentContainerStyle(s.body).children(options.children),
			options.footer !== undefined && h.view.style(s.footer).children(options.footer),
		)
	const modal = Modal(h, {
		onRequestClose: () => options.onOpenChange(false),
		transparent: true,
		animationType: options.instant === true ? "none" : "fade",
		statusBarTranslucent: true,
	}).children(h.view.style(s.frame).children(scrim, panel))
	return options.key === undefined ? modal : modal.key(options.key)
}

/** The dialog's content, spaced as the dialog spaces its own. */
export const DialogBody = <M, R = never>(h: Native.H<M>, children: Native.NoTextInput<M, R>) =>
	h.view.style(styles(themeOf(h)).body).children(children)

export interface ConfirmDialogOptions<M, R = never> {
	/** Whether the dialog shows. The caller keeps it. */
	readonly open: boolean
	/** The question, naming what goes: "Delete Website?". */
	readonly title: string
	/** What happens, and whether it can be undone. */
	readonly description: string
	/** The confirm button's text, a verb: "Delete project". */
	readonly confirmLabel: string
	/** Sent on Back and on Cancel. */
	readonly onCancel: M
	/** Sent by the confirm button. */
	readonly onConfirm: M
	/** keeps the confirm button disabled, as until a name is typed */
	readonly confirmDisabled?: boolean | undefined
	/** More content between the description and the buttons, such as a field to type the name. */
	readonly body?: Native.NoTextInput<M, R> | undefined
	/** names the confirmation among dialogs in the same view, "confirm" by default */
	readonly key?: string | undefined
}

/**
 * The person confirms a destructive action. It names exactly what goes. Back and Cancel send
 * `onCancel`; the confirm button sends `onConfirm`.
 */
export const ConfirmDialog = <M, R = never>(h: Native.H<M>, options: ConfirmDialogOptions<M, R>) =>
	Dialog(h, {
		key: options.key ?? "confirm",
		open: options.open,
		title: options.title,
		description: options.description,
		onOpenChange: () => options.onCancel,
		alert: true,
		size: "sm",
		...(options.body === undefined ? {} : { children: options.body }),
		footer: [
			Button(h, { label: t(h, "dialog.cancel"), onPress: options.onCancel }),
			Button(h, { label: options.confirmLabel, tone: "danger", onPress: options.onConfirm, ...(options.confirmDisabled === true ? { disabled: true } : {}) }),
		],
	})

export interface CreateDialogOptions<M, R = never> {
	/** names it among others in the same view */
	readonly key?: string | undefined
	/** whether it shows; the caller keeps it */
	readonly open: boolean
	/** a request to close (Back, a swipe, a press on the dimmed screen): the Model decides */
	readonly onOpenChange: (open: boolean) => M | undefined
	/** what it makes, for screen readers: "New issue". Nothing shows it */
	readonly label: string
	/** the new thing's name, as typed */
	readonly title: string
	/** what goes in the name: "Issue title" */
	readonly titlePlaceholder: string
	readonly onTitle: (title: string) => M
	/** the longer text, as typed; leave it out for a name alone */
	readonly description?: string | undefined
	/** "Add description…" by default */
	readonly descriptionPlaceholder?: string | undefined
	readonly onDescription?: ((description: string) => M) | undefined
	/** an editor in place of the description box, for @-mentions: `CommentEditor` with `bare: true` */
	readonly editor?: Native.NoTextInput<M, R> | undefined
	/** one row of property chips under the text: `PropertyPickers` with `look: "chips"` */
	readonly chips?: Native.NoTextInput<M, R> | undefined
	/** anything more, under the chips: the fuller form, for an app that wants it */
	readonly more?: Native.NoTextInput<M, R> | undefined
	/** the primary button: "Create issue" */
	readonly submitLabel: string
	/** while it saves: "Creating…" */
	readonly busyLabel?: string | undefined
	readonly busy?: boolean | undefined
	/** sent by the button, once there's a title */
	readonly onSubmit: M
	/** the browser's Mod+Shift+Enter; a phone has no keys, so the sheet closes on create */
	readonly onSubmitAndStay?: M | undefined
	/** why the last save failed, in a sentence */
	readonly error?: string | null | undefined
}

const composer = themed((t) => ({
	body: { gap: t.space.sm },
	title: { fontSize: t.font.xl, fontWeight: t.weight.medium, color: t.color.fg, paddingVertical: t.space.xs, minHeight: t.density.control },
	text: { fontSize: t.font.prose, color: t.color.fg, minHeight: t.density.listRow * 2, textAlignVertical: "top", paddingVertical: t.space.xs },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, paddingTop: t.space.sm },
	error: { ...t.type.body, color: t.color.danger },
} as const))

/**
 * A create dialog as a composer, on a phone: a sheet with no visible heading or labels, a borderless
 * name and description, a row of property chips, and the primary button, live once there's a name.
 */
export const CreateDialog = <M, R = never>(h: Native.H<M>, options: CreateDialogOptions<M, R>) => {
	const theme = themeOf(h)
	const s = composer(theme)
	const busy = options.busy === true
	const onDescription = options.onDescription
	const placeholder = options.descriptionPlaceholder ?? t(h, "dialog.addDescription")
	return Sheet(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		open: options.open,
		title: options.label,
		titleHidden: true,
		onOpenChange: options.onOpenChange,
		children: [
			h.view.style(s.body).children(
				h.input
					.style(s.title)
					.value(options.title)
					.placeholder(options.titlePlaceholder)
					.prop("placeholderTextColor", theme.color.faint)
					.prop("selectionColor", theme.color.accent)
					.prop("accessibilityLabel", options.titlePlaceholder)
					.prop("autoFocus", true)
					.prop("editable", !busy)
					.prop("returnKeyType", "next")
					.on("input", ({ value }) => options.onTitle(value)),
				options.editor !== undefined
					? options.editor
					: onDescription !== undefined &&
					h.input
						.style(s.text)
						.value(options.description ?? "")
						.placeholder(placeholder)
						.prop("placeholderTextColor", theme.color.faint)
						.prop("selectionColor", theme.color.accent)
						.prop("accessibilityLabel", placeholder)
						.prop("multiline", true)
						.prop("editable", !busy)
						.on("input", ({ value }) => onDescription(value)),
				options.chips !== undefined && h.view.style(s.chips).children(options.chips),
				options.more,
				options.error !== undefined && options.error !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(options.error),
			),
		],
		footer: [
			Button(h, { label: options.submitLabel, tone: "primary", onPress: options.onSubmit, disabled: options.title.trim() === "" || busy, busy, ...(options.busyLabel === undefined ? {} : { busyLabel: options.busyLabel }) }),
		],
	})
}
