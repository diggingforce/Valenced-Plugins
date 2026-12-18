import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { registerPurgeCommands } from './commands'
import { normalizeSettings, parsePrefixPurge } from './pacing'
import { requestPurge, stopActivePurge } from './runner'
import SettingsComponent from './settings'
import { DefaultSettings } from './types'
import type { Settings } from './types'

interface MessageActions {
	sendMessage(
		channelId: string,
		message: { content?: string },
		...rest: unknown[]
	): unknown
	receiveMessage: unknown
}

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: {
		load: true,
		default: DefaultSettings,
	},
	start({ cleanup, jsonStorage }) {
		registerPurgeCommands(cleanup, jsonStorage)

		cleanup(
			getModules(
				withProps<MessageActions>('sendMessage', 'receiveMessage'),
				messages => {
					cleanup(
						instead(messages, 'sendMessage', function (args, orig) {
							try {
								const settings = normalizeSettings(
									jsonStorage.cache as Partial<Settings> | undefined,
								)
								const content = args[1]?.content
								if (
									settings.allowPrefixTrigger &&
									typeof content === 'string'
								) {
									const parsed = parsePrefixPurge(content, settings.prefix)
									if (parsed) {
										const channelId = args[0]
										setTimeout(() => {
											if (parsed.kind === 'stop') {
												stopActivePurge()
											} else {
												void requestPurge(channelId, parsed.count, jsonStorage)
											}
										}, 50)
										return Promise.resolve()
									}
								}
							} catch {}
							return Reflect.apply(orig, this, args)
						}),
					)
				},
			),
		)

		cleanup(() => {
			stopActivePurge(true)
		})
	},
	SettingsComponent,
})
