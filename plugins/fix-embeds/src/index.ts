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

function safeBefore<
	T extends object,
	K extends keyof T,
	Fn extends (...args: never[]) => unknown = T[K] extends (
		...args: infer A
	) => infer R
		? (...args: A) => R
		: (...args: unknown[]) => unknown,
>(
	target: T,
	key: K,
	hook: (args: Parameters<Fn>) => Parameters<Fn>,
): () => void {
	try {
		return before(target as never, key as never, hook as never)
	} catch {
		const orig = target[key] as unknown as Fn
		if (typeof orig !== 'function') return () => {}
		const wrapped = function (this: unknown, ...args: Parameters<Fn>) {
			const nextArgs = hook(args)
			return Reflect.apply(orig, this, nextArgs ?? args)
		}
		try {
			Object.defineProperty(target, key, {
				value: wrapped,
				writable: true,
				configurable: true,
				enumerable: true,
			})
		} catch {
			return () => {}
		}
		return () => {
			try {
				if (target[key] === (wrapped as unknown)) {
					Object.defineProperty(target, key, {
						value: orig,
						writable: true,
						configurable: true,
						enumerable: true,
					})
				}
			} catch {}
		}
	}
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
						safeBefore(messages, 'sendMessage', args => {
							const msg = args[1]
							if (typeof msg?.content === 'string') {
								msg.content = rewriteLinks(msg.content, jsonStorage.cache)
							}
							return args
						}),
						safeBefore(messages, 'editMessage', args => {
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
