import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { before } from '@valenced/patcher'
import { rewriteLinks } from './rewriteLinks'
import SettingsComponent from './settings'
import { DefaultSettings } from './types'
import type { Settings } from './types'

interface MessagePayload {
	content?: string
	[key: string]: unknown
}

interface MessageActions {
	sendMessage(
		channelId: string,
		message: MessagePayload,
		...rest: unknown[]
	): unknown
	editMessage(
		channelId: string,
		messageId: string,
		message: MessagePayload,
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
		cleanup(
			getModules(
				withProps<MessageActions>('sendMessage', 'receiveMessage'),
				messages => {
					cleanup(
						before(messages, 'sendMessage', args => {
							const msg = args[1]
							if (typeof msg?.content === 'string') {
								msg.content = rewriteLinks(msg.content, jsonStorage.cache)
							}
							return args
						}),
						before(messages, 'editMessage', args => {
							const settings = jsonStorage.cache ?? DefaultSettings
							if (!settings.rewriteOnEdit) return args
							const msg = args[2]
							if (typeof msg?.content === 'string') {
								msg.content = rewriteLinks(msg.content, jsonStorage.cache)
							}
							return args
						}),
					)
				},
			),
		)
	},
	SettingsComponent,
})
