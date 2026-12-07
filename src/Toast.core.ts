import { Schema } from "effect"

// What posts and closes a toast, with no host: the browser's Toaster and the native one take the same
// messages, so an app's update posts a toast the same way on either.

export const ToastVariant = /* @__PURE__ */ Schema.Literals(["neutral", "success", "danger"])
export type ToastVariant = typeof ToastVariant.Type

export interface ToastInput {
	/** names the toast, so a later toast with the same id replaces it: build it from domain data */
	readonly id: string
	readonly title: string
	readonly description?: string
	readonly variant?: ToastVariant
	/** milliseconds before it closes on its own, 5000 by default; 0 keeps it until it's closed */
	readonly timeout?: number
}

/** The message that shows a toast: `$.send(ToastProvider, showToast({ ... }))`. */
export const showToast = (input: ToastInput) => ({
	_tag: "RequestedAdd" as const,
	toast: {
		id: input.id,
		title: input.title,
		type: input.variant ?? "neutral",
		...(input.description === undefined ? {} : { description: input.description }),
		...(input.timeout === undefined ? {} : { timeout: input.timeout }),
	},
})

/** The message that closes a toast before its time: `$.send(ToastProvider, closeToast(id))`. */
export const closeToast = (id: string) => ({ _tag: "RequestedClose" as const, id })

/** The variant a toast was posted with. */
export const variantOf = (toast: { readonly type?: string | undefined }): ToastVariant =>
	toast.type === "success" || toast.type === "danger" ? toast.type : "neutral"
