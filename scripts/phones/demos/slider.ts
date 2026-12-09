import { Slider } from "../../../src/native/Slider.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => Slider(h, { key: "volume", label: "Volume", value: s.get("volume", 40), step: 10, format: (n) => `${n}%`, onMove: s.set("volume") }),
	(h, s) => Slider(h, { key: "price", label: "Price", value: s.get<readonly [number, number]>("price", [20, 60]), marks: [{ value: 0, label: "$0" }, { value: 100, label: "$100" }], onMove: s.set("price") }),
)
