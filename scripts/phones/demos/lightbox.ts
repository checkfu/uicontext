import type { LightboxProps } from "../../../src/Lightbox.core.ts"
import { Lightbox } from "../../../src/native/Lightbox.ts"
import { press, scene } from "../demo.ts"

const photos: LightboxProps = {
	label: "Photos of the flat",
	items: ["Kitchen", "Hall", "Bedroom", "Balcony"].map((alt, i) => ({ id: `p${i}`, src: `/p${i}.jpg`, alt, width: 1200, height: 900 })),
}

export default scene((h) => Lightbox(h, { props: photos }), press("Hall, open full size"))
