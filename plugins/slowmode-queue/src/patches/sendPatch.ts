import { Stores } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import {
	createFilterGenerator,
	FilterScopes,
	withProps,
} from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { cloneElement, isValidElement } from 'react'
import {
	clearChatInput,
	enqueueMessage,
	hasQueuedItems,
	isFlushingChannel,
	isSlowmodeBypassed,
	readRealSlowmodeCooldown,
	setRawCooldownReader,
	setRawSendMessage,
	withSlowmodeBypass,
} from '../queue'
import type { Filter, FilterGenerator } from '@valenced/modules/finders/filters'
import type { PluginApi } from '@valenced/plugins/types'
import type { FC, MemoExoticComponent, ReactElement, ReactNode } from 'react'
import type { Settings } from '../types'

interface SlowmodeStoreTarget {
	getSlowmodeCooldownGuess: (channelId: string, type?: number) => number
	isChannelOnCooldown: (channelId: string, type?: number) => boolean
}

interface MessageActionsTarget {
	sendMessage: (
		channelId: string,
		message: Record<string, unknown>,
		clearDraft?: unknown,
		options?: Record<string, unknown>,
	) => Promise<unknown> | unknown
	receiveMessage: unknown
}

type MemoSendButton = {
	type: (...args: unknown[]) => ReactNode
}

type WithMemoName = FilterGenerator<
	<P = object>(
		name: string,
	) => Filter<{
		Result: MemoExoticComponent<FC<P>>
		Scopes: [typeof FilterScopes.Initialized]
	}>
>

const withMemoName = createFilterGenerator(
	([name], _, exports) =>
		exports !== null &&
		typeof exports === 'object' &&
		typeof exports.type === 'function' &&
		(exports.type.name === name || exports.type.displayName === name),
	([name]) => `slowmodeQueue.memo(${name})`,
	FilterScopes.Initialized,
) as WithMemoName

interface PressableProps {
	onPress?: (...args: unknown[]) => unknown
	onPressIn?: (...args: unknown[]) => unknown
	children?: ReactNode
}

function wrapPressTree(node: ReactNode, depth = 0): ReactNode {
	if (depth > 4 || node == null) return node
	if (Array.isArray(node)) {
		return node.map(child => wrapPressTree(child, depth + 1))
	}
	if (!isValidElement<PressableProps>(node)) return node

	const props = node.props
	const patchProps: Partial<PressableProps> = {}
	let changed = false

	if (typeof props?.onPress === 'function') {
		const origPress = props.onPress
		patchProps.onPress = (...pressArgs: unknown[]) =>
			withSlowmodeBypass(() => origPress(...pressArgs))
		changed = true
	}

	if (typeof props?.onPressIn === 'function') {
		const origPressIn = props.onPressIn
		patchProps.onPressIn = (...pressArgs: unknown[]) =>
			withSlowmodeBypass(() => origPressIn(...pressArgs))
		changed = true
	}

	let nextChildren = props?.children
	if (nextChildren !== undefined) {
		const wrapped = wrapPressTree(nextChildren, depth + 1)
		if (wrapped !== nextChildren) {
			nextChildren = wrapped
			changed = true
		}
	}

	if (!changed) return node
	if (nextChildren !== props?.children) {
		return cloneElement(
			node as ReactElement<PressableProps>,
			patchProps,
			nextChildren,
		)
	}
	return cloneElement(node as ReactElement<PressableProps>, patchProps)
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

interface SlowmodeModule {
	default?: SlowmodeStoreTarget
	SlowmodeType?: unknown
}

export function patchSlowmodeSend(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
): void {
	let patchedSlowmode = false

	const patchSlowmodeStore = (
		slowmodeStore: SlowmodeStoreTarget | undefined,
	) => {
		if (patchedSlowmode || !slowmodeStore) return
		if (
			typeof slowmodeStore.getSlowmodeCooldownGuess !== 'function' &&
			typeof slowmodeStore.isChannelOnCooldown !== 'function'
		) {
			return
		}
		patchedSlowmode = true

		if (typeof slowmodeStore.getSlowmodeCooldownGuess === 'function') {
			const rawGuess =
				slowmodeStore.getSlowmodeCooldownGuess.bind(slowmodeStore)
			setRawCooldownReader(channelId => rawGuess(channelId, 0))
			cleanup(
				() => setRawCooldownReader(null),
				safeInstead(
					slowmodeStore,
					'getSlowmodeCooldownGuess',
					function (args, orig) {
						if (isSlowmodeBypassed()) {
							return 0
						}
						return Reflect.apply(orig, this, args)
					},
				),
			)
		}

		if (typeof slowmodeStore.isChannelOnCooldown === 'function') {
			cleanup(
				safeInstead(
					slowmodeStore,
					'isChannelOnCooldown',
					function (args, orig) {
						const type = args[1]
						if (type === undefined || type === 0) {
							return false
						}
						return Reflect.apply(orig, this, args)
					},
				),
			)
		}
	}

	patchSlowmodeStore(
		Stores.SlowmodeStore as unknown as SlowmodeStoreTarget | undefined,
	)

	cleanup(
		getModules(
			withProps<SlowmodeModule>('SlowmodeType'),
			mod =>
				patchSlowmodeStore(mod?.default as SlowmodeStoreTarget | undefined),
			{ returnNamespace: true },
		),
	)

	let patchedSendBtn = false
	cleanup(
		getModules(withMemoName('ChatInputSendButton'), mod => {
			const target = mod as unknown as MemoSendButton | undefined
			if (patchedSendBtn || typeof target?.type !== 'function') return
			patchedSendBtn = true

			cleanup(
				safeInstead(target, 'type', function (args, orig) {
					const rendered = withSlowmodeBypass(() =>
						Reflect.apply(orig, this, args),
					)
					return wrapPressTree(rendered)
				}),
			)
		}),
	)

	let patchedMessages = false
	cleanup(
		getModules(
			withProps<MessageActionsTarget>('sendMessage', 'receiveMessage'),
			messages => {
				if (patchedMessages || typeof messages?.sendMessage !== 'function') {
					return
				}
				patchedMessages = true

				const origBound = messages.sendMessage.bind(messages)
				setRawSendMessage((channelId, msg, clearDraft, options) =>
					origBound(channelId, msg, clearDraft, options),
				)

				cleanup(
					() => setRawSendMessage(null),
					safeInstead(messages, 'sendMessage', function (args, orig) {
						const [channelId, message, , options] = args
						if (
							typeof channelId !== 'string' ||
							!channelId ||
							isFlushingChannel(channelId) ||
							!message ||
							typeof message.content !== 'string' ||
							message.content.trim().length === 0
						) {
							return Reflect.apply(orig, this, args)
						}

						const cooldownMs = readRealSlowmodeCooldown(channelId)
						if (cooldownMs <= 0 && !hasQueuedItems(channelId)) {
							return Reflect.apply(orig, this, args)
						}

						const queued = enqueueMessage(channelId, message, options)
						if (queued) {
							clearChatInput(channelId)
						}
						return Promise.resolve()
					}),
				)
			},
		),
	)
}
