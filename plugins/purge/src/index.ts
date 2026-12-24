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

function safeInstead<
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
	hook: (this: unknown, args: Parameters<Fn>, orig: Fn) => ReturnType<Fn>,
): () => void {
	try {
		return instead(target as never, key as never, hook as never)
	} catch {
		const orig = target[key] as unknown as Fn
		if (typeof orig !== 'function') return () => {}
		const wrapped = function (this: unknown, ...args: Parameters<Fn>) {
			return hook.call(this, args, orig)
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
		registerPurgeCommands(cleanup, jsonStorage)

		cleanup(
			getModules(
				withProps<MessageActions>('sendMessage', 'receiveMessage'),
				messages => {
					cleanup(
						safeInstead(messages, 'sendMessage', function (args, orig) {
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
