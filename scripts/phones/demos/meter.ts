import { Meter, MeterBreakdown } from "../../../src/native/Meter.ts"
import { screen } from "../demo.ts"

export default screen(
	(h) => Meter(h, { label: "Disk", value: 480, max: 500, valueText: "480 of 500 GB", advice: "Delete old recordings." }),
	(h) => MeterBreakdown(h, { label: "Storage", max: 50, unit: "GB", parts: [{ label: "Videos", value: 22 }, { label: "Photos", value: 8.5 }] }),
)
