import { patchRadialStatus } from './patch'
import SettingsComponent from './settings'
import { DefaultSettings } from './types'
import type { Settings } from './types'

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: {
		load: true,
		default: DefaultSettings,
	},
	start({ cleanup, jsonStorage, plugin }) {
		if (plugin.startedLate) {
			plugin.requireReload()
			return
		}
		patchRadialStatus(cleanup, jsonStorage)
	},
	stop({ plugin }) {
		plugin.requireReload()
	},
	SettingsComponent,
})
