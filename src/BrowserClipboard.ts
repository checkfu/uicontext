import { hostClipboard, writeWith, type ClipboardShape } from "./Clipboard.ts"

// The browser's clipboard, for pieces that copy: `Component.provide(browserClipboardLayer)`.

/** The browser's clipboard, which wants a press or key still being handled. */
export const browserClipboard: ClipboardShape = /* @__PURE__ */ writeWith((text) => {
	if (navigator.clipboard === undefined) throw new Error("No clipboard")
	return navigator.clipboard.writeText(text)
})

/** The browser's clipboard, unless a component above provides another. */
export const browserClipboardLayer = /* @__PURE__ */ hostClipboard(browserClipboard)
