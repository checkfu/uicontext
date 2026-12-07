import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Avatar } from "../../../Avatar.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { Address, Contact, parseAddresses, validEmail } from "../domain/Mail.ts"
import { MailIcon } from "./parts.ts"
import { localeSource } from "../../../Locale.ts"

// To, Cc or Bcc: each address a chip, typed or picked from your contacts. Typing filters the
// contacts by name or address; arrows move, Enter or Tab picks, and a comma, a semicolon or leaving
// the field turns what was typed into a chip. Pasting a list of addresses adds them all. Backspace
// in the empty field takes the last chip back into the field to fix it. An address that can't be
// right shows in red with the reason, so Send can refuse it before it bounces.

export const RecipientFieldEvents = UiSchema.TaggedEnum({
	/** the addresses as they should be now */
	RequestedAddresses: { addresses: Schema.Array(Address) },
})

const RecipientFieldMessage = UiSchema.TaggedEnum({
	TypedText: { text: Schema.String },
	PressedKey: { key: Schema.String },
	PastedText: { text: Schema.String },
	PickedContact: { email: Schema.String },
	ClickedRemove: { email: Schema.String },
	HoveredOption: { index: Schema.Number },
	LeftField: {},
})

const RecipientFieldProps = Schema.Struct({
	/** unique on the page */
	id: Schema.String,
	label: Schema.String,
	addresses: Schema.Array(Address),
	contacts: Schema.Array(Contact),
})
type RecipientFieldProps = typeof RecipientFieldProps.Type

const RecipientFieldModel = Schema.Struct({ text: Schema.String, active: Schema.Number, closed: Schema.Boolean })
type RecipientFieldModel = typeof RecipientFieldModel.Type

const styles = stylex.create({
	field: { position: "relative", display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs, flexGrow: 1, minWidth: 0, paddingBlock: space.xs },
	chip: { display: "inline-flex", alignItems: "center", gap: space.xs, maxWidth: "100%", minWidth: 0, height: `calc(${density.control} - 8px)`, paddingInlineStart: 3, paddingInlineEnd: space.xxs,
		borderRadius: corner.pill, backgroundColor: color.raised, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, fontSize: font.sm },
	bad: { backgroundColor: `color-mix(in srgb, ${color.danger} 10%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color.danger} 40%, transparent)`, color: color.danger },
	chipText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, paddingInlineStart: space.xxs },
	remove: { display: "grid", placeItems: "center", flexShrink: 0, width: 20, height: 20, padding: 0, borderWidth: 0, borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.muted, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	input: { flexGrow: 1, flexBasis: "8rem", minWidth: "6rem", height: `calc(${density.control} - 4px)`, padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg,
		fontFamily: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, outline: "none" },
	list: { position: "absolute", insetInlineStart: 0, top: "100%", zIndex: 5, display: "grid", width: "min(100%, 22rem)", maxHeight: "16rem", overflowY: "auto",
	overscrollBehavior: "contain",
		margin: 0, marginTop: space.xs, padding: space.xs, listStyle: "none", borderRadius: `calc(${corner.popover} - 4px)`, backgroundColor: color.overlay, boxShadow: elevation.menu },
	option: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", alignItems: "center", gap: space.md, minHeight: `calc(${density.control} + 8px)`, paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`, cursor: "pointer", transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
	optionOn: { backgroundColor: color.hover },
	optionText: { display: "grid", minWidth: 0, lineHeight: 1.3 },
	optionName: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	optionEmail: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	mark: { backgroundColor: "transparent", color: "inherit", fontWeight: weight.bold },
	gone: { display: "none" },
	hidden: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

const suggestionsOf = (props: RecipientFieldProps, text: string) => {
	const needle = text.trim().toLowerCase()
	if (needle === "") return []
	const taken = new Set(props.addresses.map((a) => a.email.toLowerCase()))
	return props.contacts
		.filter((c) => !taken.has(c.email.toLowerCase()) && (c.name.toLowerCase().split(/\s+/u).some((part) => part.startsWith(needle)) || c.name.toLowerCase().startsWith(needle) || c.email.toLowerCase().startsWith(needle)))
		.slice(0, 6)
}

const merge = (current: ReadonlyArray<Address>, added: ReadonlyArray<Address>) => {
	const seen = new Set(current.map((a) => a.email.toLowerCase()))
	return [...current, ...added.filter((a) => !seen.has(a.email.toLowerCase()) && (seen.add(a.email.toLowerCase()), true))]
}

/** A contact named in the typed address book: "Priya" → Priya Varma's address. */
const resolve = (contacts: ReadonlyArray<Contact>, a: Address): Address => {
	const known = contacts.find((c) => c.email.toLowerCase() === a.email.toLowerCase())
	return known !== undefined && a.name === "" ? { name: known.name, email: known.email } : a
}

export const RecipientField = Html.component({
	name: "RecipientField",
	props: RecipientFieldProps,
	model: RecipientFieldModel,
	message: RecipientFieldMessage,
	events: RecipientFieldEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ text: "", active: 0, closed: false }),
	update: {
		TypedText: ($, { text }) => {
			// a separator ends an address: everything before the last one becomes chips
			const cut = Math.max(text.lastIndexOf(","), text.lastIndexOf(";"))
			if (cut === -1) return $.evolve({ text, active: 0, closed: false })
			const added = parseAddresses(text.slice(0, cut)).map((a) => resolve($.props.contacts, a))
			return $.evolve({ text: text.slice(cut + 1).trimStart(), active: 0, closed: false })
				.emit(RecipientFieldEvents.RequestedAddresses({ addresses: merge($.props.addresses, added) }))
		},
		PastedText: ($, { text }) => {
			const added = parseAddresses(`${$.model.text}${text}`).map((a) => resolve($.props.contacts, a))
			return $.evolve({ text: "", active: 0 }).emit(RecipientFieldEvents.RequestedAddresses({ addresses: merge($.props.addresses, added) }))
		},
		PressedKey: ($, { key }) => {
			const options = suggestionsOf($.props, $.model.text)
			const open = options.length > 0 && !$.model.closed
			switch (key) {
				case "ArrowDown": return open ? $.evolve({ active: ($.model.active + 1) % options.length }) : $.model
				case "ArrowUp": return open ? $.evolve({ active: ($.model.active - 1 + options.length) % options.length }) : $.model
				case "Escape": return $.evolve({ closed: true })
				case "Backspace": {
					const last = $.props.addresses[$.props.addresses.length - 1]
					if ($.model.text !== "" || last === undefined) return $.model
					// the last chip comes back as text, to fix a typo rather than retype it
					return $.evolve({ text: last.email }).emit(RecipientFieldEvents.RequestedAddresses({ addresses: $.props.addresses.slice(0, -1) }))
				}
				default: {
					const picked = open ? options[Math.min($.model.active, options.length - 1)] : undefined
					const added = picked !== undefined ? [{ name: picked.name, email: picked.email }] : parseAddresses($.model.text).map((a) => resolve($.props.contacts, a))
					if (added.length === 0) return $.model
					return $.evolve({ text: "", active: 0 }).emit(RecipientFieldEvents.RequestedAddresses({ addresses: merge($.props.addresses, added) }))
				}
			}
		},
		PickedContact: ($, { email }) => {
			const contact = $.props.contacts.find((c) => c.email === email)
			if (contact === undefined) return $.model
			return $.evolve({ text: "", active: 0 }).emit(RecipientFieldEvents.RequestedAddresses({ addresses: merge($.props.addresses, [{ name: contact.name, email: contact.email }]) }))
		},
		ClickedRemove: ($, { email }) => $.emit(RecipientFieldEvents.RequestedAddresses({ addresses: $.props.addresses.filter((a) => a.email !== email) })),
		HoveredOption: ($, { index }) => $.evolve({ active: index }),
		LeftField: ($) => {
			// leaving with a name half typed takes the suggestion it points at (Tab moves on this way)
			const options = suggestionsOf($.props, $.model.text)
			const picked = !$.model.closed && !validEmail($.model.text.trim()) ? options[Math.min($.model.active, options.length - 1)] : undefined
			if (picked !== undefined) return $.evolve({ text: "", closed: true, active: 0 }).emit(RecipientFieldEvents.RequestedAddresses({ addresses: merge($.props.addresses, [{ name: picked.name, email: picked.email }]) }))
			const added = parseAddresses($.model.text).map((a) => resolve($.props.contacts, a))
			if (added.length === 0) return $.evolve({ closed: true })
			return $.evolve({ text: "", closed: true }).emit(RecipientFieldEvents.RequestedAddresses({ addresses: merge($.props.addresses, added) }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const options = suggestionsOf(props, model.text)
		const open = options.length > 0 && !model.closed
		const active = Math.min(model.active, options.length - 1)
		const listId = `${props.id}-options`
		const optionId = (i: number) => `${props.id}-option-${i}`
		const highlight = (text: string) => {
			const needle = model.text.trim().toLowerCase()
			const at = text.toLowerCase().indexOf(needle)
			return at < 0 || needle === "" ? text : [text.slice(0, at), h.mark.attrs(sx(styles.mark)).children(text.slice(at, at + needle.length)), text.slice(at + needle.length)]
		}
		const commitKeys = (payload: { readonly key: string; readonly composing: boolean; readonly shift: boolean; readonly meta: boolean; readonly ctrl: boolean }) => {
			if (payload.composing || payload.meta || payload.ctrl) return undefined
			switch (payload.key) {
				case "ArrowDown": case "ArrowUp": return open ? RecipientFieldMessage.PressedKey({ key: payload.key }) : undefined
				case "Escape": return open ? RecipientFieldMessage.PressedKey({ key: payload.key }) : undefined
				case "Enter": return open || model.text.trim() !== "" ? RecipientFieldMessage.PressedKey({ key: payload.key }) : undefined
				case "Backspace": return model.text === "" && props.addresses.length > 0 ? RecipientFieldMessage.PressedKey({ key: payload.key }) : undefined
				default: return undefined
			}
		}
		return h.div.attrs(sx(styles.field)).children(
			h.label.attrs({ for: props.id, ...sx(styles.hidden) }).children(props.label),
			props.addresses.map((a) => {
				const ok = validEmail(a.email)
				return h.span.key(a.email).attrs({ title: ok ? a.email : `“${a.email}” isn’t an email address`, ...sx(styles.chip, !ok && styles.bad) }).children(
					Avatar(h, { id: a.email, name: a.name || a.email, size: "xs", decorative: true }),
					h.span.attrs(sx(styles.chipText)).children(a.name || a.email),
					h.button.attrs({ type: "button", "aria-label": `Remove ${a.name || a.email}`, ...sx(styles.remove) }).on("click", RecipientFieldMessage.ClickedRemove({ email: a.email })).children(MailIcon(h, "close", 12)),
				)
			}),
			h.input.key("field").attrs({
				id: props.id, type: "text", autocomplete: "off", spellcheck: "false", role: "combobox",
				"aria-expanded": `${open}`, "aria-controls": listId, "aria-autocomplete": "list",
				"aria-activedescendant": open ? optionId(active) : undefined,
				"aria-describedby": props.addresses.some((a) => !validEmail(a.email)) ? `${props.id}-problem` : undefined,
				...sx(styles.input),
			}).value(model.text)
				.on("input", ({ value }) => RecipientFieldMessage.TypedText({ text: value }))
				.on("keydown", commitKeys, { preventDefault: true })
				.on("paste", ({ text }) => (/[,;\n]/u.test(text) || /@/u.test(text) ? RecipientFieldMessage.PastedText({ text }) : undefined), { preventDefault: true })
				.on("blur", RecipientFieldMessage.LeftField()),
			props.addresses.some((a) => !validEmail(a.email)) && h.span.attrs({ id: `${props.id}-problem`, ...sx(styles.hidden) }).children("One address isn’t valid."),
			h.ul.attrs({ id: listId, role: "listbox", "aria-label": `${props.label} suggestions`, ...sx(styles.list, !open && styles.gone) }).children(
				open && options.map((c, i) => h.li.key(c.email).attrs({ id: optionId(i), role: "option", "aria-selected": `${i === active}`, ...sx(styles.option, i === active && styles.optionOn) })
					// pressing keeps focus in the field, so leaving it doesn't commit the half-typed text first
					.on("mousedown", RecipientFieldMessage.HoveredOption({ index: i }), { preventDefault: true })
					.on("pointermove", () => (i === active ? undefined : RecipientFieldMessage.HoveredOption({ index: i })))
					.on("click", RecipientFieldMessage.PickedContact({ email: c.email }))
					.children(
						Avatar(h, { id: c.email, name: c.name || c.email, size: "sm", decorative: true }),
						h.span.attrs(sx(styles.optionText)).children(
							h.span.attrs(sx(styles.optionName)).children(highlight(c.name || c.email)),
							h.span.attrs(sx(styles.optionEmail)).children(highlight(c.email)),
						),
					)),
			),
		)
	},
})
