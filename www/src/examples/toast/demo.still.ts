import type { Html } from "@effect/ui/html"
import { ToastPreview } from "../../../../src/Toast.ts"

// A stack of toasts as it looks on screen; the buttons above post real ones at the bottom right
//.

export const ToastStackStill = <M>(h: Html.H<M>) =>
	ToastPreview(h, {
		toasts: [
			{ id: "saved", title: "Changes saved", variant: "success" },
			{ id: "export", title: "Export ready", description: "It stays here until you close it." },
			{ id: "failed", title: "Couldn't sync your calendar", description: "Reconnect it from Settings → Connections.", variant: "danger" },
		],
	})
