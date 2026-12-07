import { Component, Mount } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Effect, Schema, Stream } from "effect"
import type { PreviewDirection } from "./Themes.ts"
import { sx } from "../../src/Sx.ts"
import * as stylex from "@stylexjs/stylex"
import { whenAppearance } from "./appearance.ts"
import { stage } from "./stage.ts"
import { color, weight } from "../../src/tokens.stylex.ts"

const phoneScreen = stylex.create({ half: { position: "absolute", inset: 0 } })

const mark = stylex.create({
	root: {
		flexShrink: 0,
		paddingBlock: "0.0625rem",
		paddingInline: "0.375rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "999px",
		color: color.muted,
		fontSize: "0.6875rem",
		fontWeight: weight.medium,
		lineHeight: 1.4,
		whiteSpace: "nowrap",
	},
})

/** "Native" on a card whose piece or template also has an Effect UI Native view. */
export const NativeMark = <M>(h: Html.H<M>) => h.span.attrs({ title: "Has an Effect UI Native view", ...sx(mark.root) }).children("Native")

// A piece's native view on a phone. The site build draws each one (scripts/phones.ts) to a static
// file per piece and theme, holding the light and the dark screen; the page fetches it when the
// reader picks Phone. It's a drawing of the native view, close but not the platform's own controls.
// `bun run dev` and the build both draw them; without that, no piece has a Native tab.

const listed = import.meta.glob<ReadonlyArray<string>>("./generated/phones.json", { eager: true, import: "default" })
const phones = new Set(Object.values(listed)[0] ?? [])
const listedTemplates = import.meta.glob<ReadonlyArray<string>>("./generated/phone-templates.json", { eager: true, import: "default" })
const templatePhones = new Set(Object.values(listedTemplates)[0] ?? [])

/** Whether the build drew `slug` on a phone. */
export const hasPhone = (slug: string) => phones.has(slug)

/** Whether the build drew template `slug`'s native app. */
export const hasTemplatePhone = (slug: string) => templatePhones.has(slug)

/** Fills the phone with its drawing, again when the theme changes: its light and dark screens each in their own half. */
const ShowPhone = Mount.make("Phone.Show", { args: { src: Schema.String } }, (node: HTMLElement, { src }, changes) => {
	const show = (href: string) =>
		Effect.promise(() => fetch(href).then((response) => (response.ok ? response.text() : "")).catch(() => "")).pipe(
			Effect.map((html) => {
				const [light, dark] = [...node.children] as Array<HTMLElement>
				// the dev server answers a missing file with the site's page
				if (!html.startsWith("<!--phone-->") || light === undefined || dark === undefined) {
					node.textContent = "Couldn’t load the phone. Reload to retry."
					return
				}
				const drawn = document.createElement("template")
				drawn.innerHTML = html
				light.innerHTML = drawn.content.querySelector(".when-light")?.innerHTML ?? ""
				dark.innerHTML = drawn.content.querySelector(".when-dark")?.innerHTML ?? ""
			}),
		)
	return show(src).pipe(Effect.andThen(Stream.runForEach(changes, (next) => show(next.src))), Effect.as(Component.noop))
})

/** The stage with the phone on it. */
export const PhoneStage = <M>(h: Html.H<M>, slug: string, direction: PreviewDirection, src = `/phone/${slug}.html`) =>
	h.div.attrs({ "data-copy-skip": "", ...sx(stage.root, stage.top, stage.phone) }).children(
		h.div.key(`phone:${slug}`).attrs({ dir: direction, role: "img", "aria-label": "The native view, drawn on a phone", ...sx(stage.phoneFrame) })
			.onMount(ShowPhone({ src }))
			.children(h.div.attrs(sx(whenAppearance.light, phoneScreen.half)), h.div.attrs(sx(whenAppearance.dark, phoneScreen.half))),
	)
