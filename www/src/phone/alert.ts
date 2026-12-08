import { sans } from "./css.ts"

// The system alert a native app asks for, drawn over the screen as each platform draws it. iOS: a
// title, a message, an optional field for a prompt, and the buttons side by side (two) or stacked
// (more). Android: a rounded card with its buttons as words at the end, which Back or a tap outside
// closes when the app lets it.

export interface AlertArgs {
	readonly title?: string
	readonly message?: string
	/** each button as `{ [key]: text }` */
	readonly buttons?: ReadonlyArray<Readonly<Record<string, string>>>
	readonly type?: string
	readonly defaultValue?: string
	readonly cancelButtonKey?: string
	readonly destructiveButtonKey?: string
	readonly preferredButtonKey?: string
}

/** Shows the alert in `screen` until a button is pressed, then calls `done` with its key and any text typed. */
export const showAlert = (screen: HTMLElement, dark: boolean, args: AlertArgs, done: (key: string, value?: unknown) => void) => {
	const scrim = document.createElement("div")
	scrim.setAttribute("data-alert", "")
	scrim.style.cssText = `position:absolute;inset:0;z-index:20;display:grid;place-items:center;background:rgba(0,0,0,.32);font-family:${sans};animation:native-fade .15s ease-out`
	const card = document.createElement("div")
	card.setAttribute("role", "alertdialog")
	card.setAttribute("aria-modal", "true")
	const ink = dark ? "#fff" : "#000"
	card.style.cssText = `width:270px;border-radius:14px;overflow:hidden;text-align:center;background:${dark ? "rgba(44,44,46,.96)" : "rgba(242,242,247,.96)"};color:${ink};backdrop-filter:blur(20px)`
	const body = document.createElement("div")
	body.style.cssText = "padding:19px 16px 16px;display:grid;gap:4px"
	if (args.title) {
		const title = document.createElement("div")
		title.id = `alert-${Math.random().toString(36).slice(2)}`
		title.style.cssText = "font-weight:600;font-size:17px;line-height:22px"
		title.textContent = args.title
		card.setAttribute("aria-labelledby", title.id)
		body.append(title)
	}
	if (args.message) {
		const message = document.createElement("div")
		message.style.cssText = "font-size:13px;line-height:18px;white-space:pre-wrap"
		message.textContent = args.message
		body.append(message)
	}
	let field: HTMLInputElement | undefined
	if (args.type !== undefined && args.type !== "default") {
		field = document.createElement("input")
		field.type = args.type === "secure-text" ? "password" : "text"
		field.value = args.defaultValue ?? ""
		field.style.cssText = `margin-top:12px;padding:6px 8px;border-radius:7px;border:0.5px solid rgba(127,127,127,.4);font:13px ${sans};background:${dark ? "#1c1c1e" : "#fff"};color:${ink};outline:none`
		body.append(field)
	}
	card.append(body)
	const buttons = (args.buttons?.length ? args.buttons : [{ ok: "OK" }]).map((b) => Object.entries(b)[0]!)
	const row = document.createElement("div")
	row.style.cssText = `display:flex;flex-direction:${buttons.length === 2 ? "row" : "column"};border-top:0.5px solid rgba(127,127,127,.4)`
	const close = (key: string) => {
		scrim.remove()
		screen.removeEventListener("keydown", onKey, true)
		done(key, field?.value)
	}
	for (const [i, [key, text]] of buttons.entries()) {
		const button = document.createElement("button")
		button.type = "button"
		button.textContent = text
		const cancel = key === args.cancelButtonKey
		const strong = cancel || key === args.preferredButtonKey
		const tone = key === args.destructiveButtonKey ? "#ff3b30" : "#007aff"
		const line = i === 0 ? "" : buttons.length === 2 ? "border-inline-start:0.5px solid rgba(127,127,127,.4)" : "border-top:0.5px solid rgba(127,127,127,.4)"
		button.style.cssText = `flex:1;min-height:44px;border:0;${line};background:transparent;color:${tone};font:${strong ? 600 : 400} 17px ${sans};cursor:pointer`
		button.addEventListener("click", () => close(key))
		row.append(button)
	}
	card.append(row)
	scrim.append(card)
	// Escape picks the cancel button, as Back does
	const onKey = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || args.cancelButtonKey === undefined) return
		event.preventDefault()
		event.stopPropagation()
		close(args.cancelButtonKey)
	}
	screen.addEventListener("keydown", onKey, true)
	screen.append(scrim)
	;(field ?? row.querySelector("button"))?.focus({ preventScroll: true })
}

/**
 * Shows Android's dialog in `screen` until a button is pressed, or, when `cancelButtonKey` names no
 * button, until Back or a tap outside dismisses it; then calls `done` with the key.
 */
export const showDialog = (screen: HTMLElement, dark: boolean, args: AlertArgs, done: (key: string) => void) => {
	const scrim = document.createElement("div")
	scrim.setAttribute("data-alert", "")
	scrim.style.cssText = `position:absolute;inset:0;z-index:20;display:grid;place-items:center;background:rgba(0,0,0,.32);font-family:${sans};animation:native-fade .15s ease-out`
	const card = document.createElement("div")
	card.setAttribute("role", "alertdialog")
	card.setAttribute("aria-modal", "true")
	card.style.cssText = `width:min(312px,calc(100% - 48px));box-sizing:border-box;padding:24px;border-radius:28px;text-align:start;background:${dark ? "#2b2b2b" : "#f2f2f2"};color:${dark ? "#e6e6e6" : "#1c1c1c"}`
	if (args.title) {
		const title = document.createElement("div")
		title.id = `alert-${Math.random().toString(36).slice(2)}`
		title.style.cssText = "font-size:24px;line-height:32px;margin-bottom:16px"
		title.textContent = args.title
		card.setAttribute("aria-labelledby", title.id)
		card.append(title)
	}
	if (args.message) {
		const message = document.createElement("div")
		message.style.cssText = `font-size:14px;line-height:20px;white-space:pre-wrap;color:${dark ? "#c4c4c4" : "#474747"}`
		message.textContent = args.message
		card.append(message)
	}
	const row = document.createElement("div")
	row.style.cssText = "display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:24px"
	const close = (key: string) => {
		scrim.remove()
		screen.removeEventListener("keydown", onKey, true)
		done(key)
	}
	for (const [key, text] of (args.buttons?.length ? args.buttons : [{ ok: "OK" }]).map((b) => Object.entries(b)[0]!)) {
		const button = document.createElement("button")
		button.type = "button"
		button.textContent = text
		button.style.cssText = `min-height:40px;padding:0 12px;border:0;border-radius:20px;background:transparent;color:${dark ? "#80cbc4" : "#00796b"};font:500 14px/20px ${sans};cursor:pointer`
		button.addEventListener("click", () => close(key))
		row.append(button)
	}
	card.append(row)
	scrim.append(card)
	const cancel = args.cancelButtonKey
	scrim.addEventListener("click", (event) => {
		if (event.target === scrim && cancel !== undefined) close(cancel)
	})
	// Escape is Back
	const onKey = (event: KeyboardEvent) => {
		if (event.key !== "Escape") return
		event.preventDefault()
		event.stopPropagation()
		if (cancel !== undefined) close(cancel)
	}
	screen.addEventListener("keydown", onKey, true)
	screen.append(scrim)
	if (!matchMedia("(prefers-reduced-motion: reduce)").matches) card.animate([{ opacity: 0, transform: "scale(.92)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(.05,.7,.1,1)" })
	row.querySelector("button")?.focus({ preventScroll: true })
}
