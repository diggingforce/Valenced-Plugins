import { ToastActionCreators } from '@valenced/discord/actions'
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { getErrorStack } from '@valenced/utils/error'
import SettingsComponent from './settings'
import { splitMessage } from './splitMessage'
import { DefaultSettings } from './types'
import type { Settings } from './types'

interface MessageMaxLengthModule {
	getMaxMessageLength(): number
}

interface SendMessagePayload {
	content: string
	[key: string]: unknown
}

interface SendMessageOptions {
	nonce?: string
	messageReference?: unknown
	allowedMentions?: unknown
	location?: string
	[key: string]: unknown
}

interface MessageActions {
	sendMessage(
		channelId: string,
		message: SendMessagePayload,
		clearDraft?: unknown,
		options?: SendMessageOptions,
	): Promise<unknown> | unknown
	receiveMessage: unknown
}

function sleep(ms: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, ms))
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

function showToast(key: string, text: string): void {
	try {
		ToastActionCreators.open(key, { text })
	} catch {}
}

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: {
		load: true,
		default: DefaultSettings,
	},
	start({ cleanup, jsonStorage, plugin }) {
		const getSettings = (): Settings => ({
			...DefaultSettings,
			...jsonStorage.cache,
		})

		let lastRealMax = 2000
		let readRealMaxLength = () => lastRealMax

		cleanup(
			getModules(
				withProps<MessageMaxLengthModule>('getMaxMessageLength'),
				mod => {
					const rawOriginal = mod.getMaxMessageLength.bind(mod)
					readRealMaxLength = () => {
						try {
							const v = rawOriginal()
							if (typeof v === 'number' && v > 0) {
								lastRealMax = v
								return v
							}
						} catch {}
						return lastRealMax
					}

					cleanup(
						safeInstead(mod, 'getMaxMessageLength', function (args, orig) {
							const realMax = Reflect.apply(orig, this, args)
							if (typeof realMax === 'number' && realMax > 0) {
								lastRealMax = realMax
							}
							const settings = getSettings()
							const effectiveChunkLimit = settings.useCustomLimit
								? Math.min(settings.customLimit, realMax)
								: realMax

							return Math.max(realMax, effectiveChunkLimit * settings.maxChunks)
						}),
					)
				},
			),
		)

		cleanup(
			getModules(
				withProps<MessageActions>('sendMessage', 'receiveMessage'),
				messages => {
					cleanup(
						safeInstead(messages, 'sendMessage', async function (args, orig) {
							const settings = getSettings()
							const [channelId, message, clearDraft, options] = args
							if (
								!message ||
								typeof message.content !== 'string' ||
								message.content.length === 0
							) {
								return Reflect.apply(orig, this, args)
							}

							const realMax = Math.max(500, readRealMaxLength())
							lastRealMax = realMax
							const chunkLimit = settings.useCustomLimit
								? Math.min(settings.customLimit, realMax)
								: realMax

							if (message.content.length <= chunkLimit) {
								return Reflect.apply(orig, this, args)
							}

							try {
								const chunks = splitMessage(message.content, {
									maxLength: chunkLimit,
									smartSplit: settings.smartSplit,
									preserveCodeblocks: settings.preserveCodeblocks,
									partNumbers: settings.partNumbers,
								})

								if (chunks.length <= 1) {
									return Reflect.apply(orig, this, args)
								}

								if (chunks.length > settings.maxChunks) {
									showToast(
										`split-msg-limit-${Date.now()}`,
										`Message needs ${chunks.length} parts (max is ${settings.maxChunks}). Change the limit in plugin settings.`,
									)
									return
								}

								if (settings.showToast) {
									showToast(
										`split-msg-send-${Date.now()}`,
										`Sending message in ${chunks.length} parts...`,
									)
								}

								let firstResult: unknown
								for (let i = 0; i < chunks.length; i++) {
									const chunkPayload: SendMessagePayload = {
										...message,
										content: chunks[i],
									}

									let chunkOptions = options
									if (i > 0 && options) {
										const restOptions: SendMessageOptions = {}
										for (const [k, v] of Object.entries(options)) {
											if (k !== 'messageReference' && k !== 'nonce') {
												restOptions[k] = v
											}
										}
										chunkOptions = restOptions
									}

									const res = await Reflect.apply(orig, this, [
										channelId,
										chunkPayload,
										i === 0 ? clearDraft : undefined,
										chunkOptions,
									])

									if (i === 0) firstResult = res

									if (i < chunks.length - 1 && settings.delayMs > 0) {
										await sleep(settings.delayMs)
									}
								}

								return firstResult
							} catch (err) {
								plugin.reportError(
									`Failed to split large message: ${getErrorStack(err)}`,
								)
								return Reflect.apply(orig, this, args)
							}
						}),
					)
				},
			),
		)
	},
	SettingsComponent,
})
