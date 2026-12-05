import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Lightbox, type LightboxItem } from "../../../../src/Lightbox.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { landscape } from "../_shared/uploads.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 44rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

// the pictures are drawn, so they're sharp at every zoom and weigh a few hundred bytes
const svg = (body: string) =>
	`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1100" viewBox="0 0 1600 1100">${body}</svg>`)}`

const living = svg(`<rect width="1600" height="1100" fill="#efe6da"/><rect y="760" width="1600" height="340" fill="#b9936c"/><rect x="980" y="160" width="420" height="420" fill="#cfe3f2" stroke="#fff" stroke-width="24"/><path d="M1190 160v420M980 370h420" stroke="#fff" stroke-width="12"/><rect x="200" y="560" width="620" height="220" rx="40" fill="#4d6b5b"/><rect x="230" y="470" width="560" height="130" rx="40" fill="#5c7d6b"/><rect x="900" y="660" width="260" height="120" rx="12" fill="#8a5a3c"/><circle cx="1290" cy="720" r="60" fill="#d7a64a"/><path d="M1290 720v-200" stroke="#3f5f4d" stroke-width="10"/><ellipse cx="1290" cy="500" rx="70" ry="40" fill="#5f8f6a"/>`)
const kitchen = svg(`<rect width="1600" height="1100" fill="#f4f1ea"/><rect y="640" width="1600" height="460" fill="#dcd3c4"/><rect x="120" y="640" width="1360" height="300" fill="#2f4858"/><rect x="120" y="600" width="1360" height="40" fill="#c9bfae"/><rect x="160" y="180" width="560" height="260" fill="#2f4858"/><rect x="880" y="180" width="560" height="260" fill="#2f4858"/><circle cx="800" cy="120" r="40" fill="#e9c46a"/><path d="M800 0v80" stroke="#333" stroke-width="6"/><rect x="560" y="520" width="120" height="80" rx="10" fill="#b5651d"/><rect x="980" y="540" width="60" height="60" rx="8" fill="#6a994e"/>`)
const bedroom = svg(`<rect width="1600" height="1100" fill="#e6e9f0"/><rect y="800" width="1600" height="300" fill="#a68a64"/><rect x="420" y="520" width="760" height="300" rx="20" fill="#f7f7f7"/><rect x="420" y="380" width="760" height="180" rx="20" fill="#7b8fa8"/><rect x="480" y="470" width="260" height="90" rx="30" fill="#fff"/><rect x="860" y="470" width="260" height="90" rx="30" fill="#fff"/><rect x="420" y="640" width="760" height="180" rx="20" fill="#c3cbd9"/><rect x="1240" y="600" width="160" height="220" rx="10" fill="#8a6e4b"/><circle cx="1320" cy="560" r="44" fill="#f2d492"/>`)
const balcony = svg(`<rect width="1600" height="1100" fill="#9cc3e4"/><circle cx="1240" cy="260" r="110" fill="#fff4d6"/><path d="M0 620l200-90 160 60 220-140 200 120 260-100 240 110 320-90v610H0z" fill="#6c8fa8"/><path d="M0 700h1600v400H0z" fill="#41698a"/><path d="M0 820h1600" stroke="#2f3e46" stroke-width="16"/><path d="M80 820v280M240 820v280M400 820v280M560 820v280M720 820v280M880 820v280M1040 820v280M1200 820v280M1360 820v280M1520 820v280" stroke="#2f3e46" stroke-width="10"/><rect x="140" y="900" width="220" height="200" rx="16" fill="#b5651d"/><ellipse cx="250" cy="880" rx="140" ry="70" fill="#4f772d"/>`)

export const photos: ReadonlyArray<LightboxItem> = [
	{ id: "living", src: living, alt: "Living room with a green sofa and a tall window", caption: "Living room, south-facing", credit: "Harbor Street Lettings", width: 1600, height: 1100 },
	{ id: "kitchen", src: kitchen, alt: "Kitchen with dark blue cabinets and a pendant light", caption: "Kitchen, refitted 2025", credit: "Harbor Street Lettings", width: 1600, height: 1100 },
	{ id: "bedroom", src: bedroom, alt: "Bedroom with a double bed and a bedside lamp", caption: "Main bedroom", credit: "Harbor Street Lettings", width: 1600, height: 1100 },
	{ id: "balcony", src: balcony, alt: "View from the balcony over the harbor at sunrise", caption: "From the balcony", credit: "Harbor Street Lettings", width: 1600, height: 1100 },
	{ id: "area", src: landscape, alt: "Hills and a lake a short walk from the flat", caption: "Birchwood Lake, ten minutes away", credit: "Photo by a tenant", width: 1600, height: 900 },
]

const Message = UiSchema.TaggedEnum({ Viewed: { id: Schema.String } })

export const FlatPhotos = Html.component({
	name: "FlatPhotos",
	model: Schema.Struct({ seen: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ seen: [] }),
	update: { Viewed: ($, { id }) => $.evolve({ seen: $.model.seen.includes(id) ? $.model.seen : [...$.model.seen, id] }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			Lightbox(h, {
				key: "flat",
				props: { label: "Photos of the flat", items: photos, columns: 3 },
				onEmit: { ViewedItem: ({ id }) => Message.Viewed({ id }) },
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.seen.length === 0 ? "" : `Seen ${model.seen.length} of ${photos.length}.`),
		),
})

export const example = { title: "Photos of a flat", description: "Open one, then use the arrows, a swipe or the strip. Click a picture or press + to zoom where you click and move to look around; Escape goes back to the thumbnail." }
