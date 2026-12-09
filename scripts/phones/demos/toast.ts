import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Button } from "../../../src/native/Button.ts"
import { themeOf, themeSource } from "../../../src/native/Theme.ts"
import { showToast, ToastProvider, Toaster } from "../../../src/native/Toast.ts"
import { noop, press, scene, styles } from "../demo.ts"

const ToastMessage = UiSchema.TaggedEnum({ Archived: {} })

const Poster = Native.component({ name: "PhoneToastPoster", model: Schema.Struct({}), message: ToastMessage, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: { Archived: ($) => $.send(ToastProvider, showToast({ id: "archived", title: "Issue archived", description: "ENG-41 moved to the archive.", variant: "success", timeout: 0 })) },
	view: (h) => h.view.style(styles(themeOf(h)).body).children(Button(h, { label: "Archive", onPress: ToastMessage.Archived() })),
})

// the toaster's body is the app's; drawn here as one view
export default scene((h) => Toaster(h, { children: [Poster(h, {})], action: () => ({ label: "Undo", message: noop }) }) as never, press("Archive"))
