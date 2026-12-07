// Metro with Effect UI: a release build is pre-bundled with Vite, which tree-shakes effect; in
// development Metro serves the sources with Fast Refresh.
import { NativeMetro } from "@effect/ui-native/node"
import ExpoMetro from "expo/metro-config"

export default NativeMetro.withEffectUi(ExpoMetro.getDefaultConfig(import.meta.dirname))
