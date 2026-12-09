import { Menu } from "../../../src/native/Menu.ts"
import { entries, padded, press } from "../demo.ts"

export default padded((h) => Menu(h, { props: { label: "Options", entries } }), press("Options"))
