import { registerLandsatCommand } from './commands'
import { clearTileCache } from './renderer'
import SettingsComponent from './settings'

export default plugin({
	start({ cleanup }) {
		registerLandsatCommand(cleanup)
		cleanup(() => {
			clearTileCache()
		})
	},
	SettingsComponent,
})
