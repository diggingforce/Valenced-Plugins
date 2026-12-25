import SettingsComponent from './settings'
import { startTracking } from './tracker'
import { DefaultSettings } from './types'
import type { PluginApiWithToasts } from './notify'
import type { Settings } from './types'

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: {
		load: true,
		default: DefaultSettings,
	},
	start(api) {
		startTracking(api as PluginApiWithToasts)
	},
	SettingsComponent,
})
