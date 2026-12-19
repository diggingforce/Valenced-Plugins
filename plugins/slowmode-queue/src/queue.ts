import { ToastActionCreators } from '@valenced/discord/actions'
import { Stores } from '@valenced/discord/flux'
import { lookupModule } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { useEffect, useState } from 'react'
import { MAX_QUEUED_PER_CHANNEL, normalizeSettings } from './types'
import type { JsonStorage } from '@valenced/json-storage'
import type { ChannelQueueSnapshot, QueuedMessage, Settings } from './types'

const SLOWMODE_TYPE_SEND_MESSAGE = 0
const MAX_RETRIES = 3

interface SlowmodeStoreLike {
	getSlowmodeCooldownGuess?: (channelId: string, type?: number) => number
	isChannelOnCooldown?: (channelId: string, type?: number) => boolean
}

interface ChannelStoreLike {
	getChannel?: (
		id: string,
	) => { id?: string; name?: string; rateLimitPerUser?: number } | undefined
}

interface DraftActionsLike {
	clearDraft?: (channelId: string, draftType: number) => void
}

interface InputRefTrackerLike {
	getChatInputRef?: (
		channelId?: string,
	) => { clear?: () => void; setText?: (value: string) => void } | undefined
	getBestActiveInputForChannelId?: (
		channelId: string,
	) => { clear?: () => void; setText?: (value: string) => void } | undefined
}

export type RawSendFn = (
	channelId: string,
	message: Record<string, unknown>,
	clearDraft?: unknown,
	options?: Record<string, unknown>,
) => Promise<unknown> | unknown

interface ChannelQueueState {
	items: QueuedMessage[]
	sending: boolean
	nextSendAt: number | null
	timer: ReturnType<typeof setTimeout> | null
}

const queues = new Map<string, ChannelQueueState>()
const listeners = new Set<() => void>()
const flushingChannels = new Set<string>()

let bypassSlowmodeDepth = 0
let rawCooldownReader: ((channelId: string) => number) | null = null
let rawSendMessage: RawSendFn | null = null
let activeStorage: JsonStorage<Settings> | null = null
let nextItemSeq = 1

export function setQueueStorage(storage: JsonStorage<Settings> | null): void {
	activeStorage = storage
}

export function setRawCooldownReader(
	fn: ((channelId: string) => number) | null,
): void {
	rawCooldownReader = fn
}

export function setRawSendMessage(fn: RawSendFn | null): void {
	rawSendMessage = fn
}

export function isSlowmodeBypassed(): boolean {
	return bypassSlowmodeDepth > 0
}

export function withSlowmodeBypass<T>(fn: () => T): T {
	bypassSlowmodeDepth++
	try {
		return fn()
	} finally {
		bypassSlowmodeDepth--
	}
}

export function isFlushingChannel(channelId: string): boolean {
	return flushingChannels.has(channelId)
}

export function getSettings(): Settings {
	return normalizeSettings(
		activeStorage?.cache as Partial<Settings> | undefined,
	)
}

export function showToast(key: string, text: string): void {
	if (!getSettings().showToasts) return
	try {
		ToastActionCreators.open(key, { text })
	} catch {}
}

export function formatCountdown(ms: number): string {
	const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
	if (totalSeconds <= 0) return 'now'
	if (totalSeconds < 60) return `${totalSeconds}s`
	const hours = Math.floor(totalSeconds / 3600)
	const minutes = Math.floor((totalSeconds % 3600) / 60)
	const seconds = totalSeconds % 60
	if (hours > 0) {
		return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
	}
	return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`
}

export function readRealSlowmodeCooldown(channelId: string): number {
	if (!channelId) return 0
	try {
		if (rawCooldownReader) {
			const val = rawCooldownReader(channelId)
			if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
				return val
			}
			return 0
		}
		const store = Stores.SlowmodeStore as SlowmodeStoreLike | undefined
		if (typeof store?.getSlowmodeCooldownGuess === 'function') {
			const val = store.getSlowmodeCooldownGuess(
				channelId,
				SLOWMODE_TYPE_SEND_MESSAGE,
			)
			if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
				return val
			}
		}
	} catch {}
	return 0
}

export function getChannelSlowmodeMs(channelId: string): number {
	try {
		const store = Stores.ChannelStore as ChannelStoreLike | undefined
		const seconds = store?.getChannel?.(channelId)?.rateLimitPerUser
		if (
			typeof seconds === 'number' &&
			Number.isFinite(seconds) &&
			seconds > 0
		) {
			return seconds * 1000
		}
	} catch {}
	return 0
}

export function getChannelLabel(channelId: string): string {
	try {
		const store = Stores.ChannelStore as ChannelStoreLike | undefined
		const name = store?.getChannel?.(channelId)?.name
		if (name) return `#${name}`
	} catch {}
	return channelId
}

export function clearChatInput(channelId: string): void {
	try {
		const [draftMod] = lookupModule(withProps<DraftActionsLike>('clearDraft'))
		draftMod?.clearDraft?.(channelId, 0)
	} catch {}
	try {
		const [inputMod] = lookupModule(
			withProps<InputRefTrackerLike>('getChatInputRef'),
		)
		const ref =
			inputMod?.getBestActiveInputForChannelId?.(channelId) ??
			inputMod?.getChatInputRef?.(channelId)
		ref?.clear?.()
	} catch {}
}

function notify(): void {
	for (const fn of listeners) {
		try {
			fn()
		} catch {}
	}
}

export function subscribeQueue(fn: () => void): () => void {
	listeners.add(fn)
	return () => {
		listeners.delete(fn)
	}
}

function getEmptySnapshot(channelId: string): ChannelQueueSnapshot {
	return {
		channelId,
		items: [],
		sending: false,
		nextSendAt: null,
	}
}

export function getChannelQueueSnapshot(
	channelId: string | null | undefined,
): ChannelQueueSnapshot {
	if (!channelId) return getEmptySnapshot('')
	const state = queues.get(channelId)
	if (!state) return getEmptySnapshot(channelId)
	return {
		channelId,
		items: [...state.items],
		sending: state.sending,
		nextSendAt: state.nextSendAt,
	}
}

export function getAllQueueSnapshots(): ChannelQueueSnapshot[] {
	const result: ChannelQueueSnapshot[] = []
	for (const [channelId, state] of queues) {
		if (state.items.length === 0) continue
		result.push({
			channelId,
			items: [...state.items],
			sending: state.sending,
			nextSendAt: state.nextSendAt,
		})
	}
	return result
}

export function hasQueuedItems(channelId: string): boolean {
	const state = queues.get(channelId)
	return Boolean(state && state.items.length > 0)
}

function cloneRecordWithoutKeys(
	obj: Record<string, unknown> | undefined,
	omit: ReadonlySet<string>,
): Record<string, unknown> | undefined {
	if (!obj || typeof obj !== 'object') return undefined
	const out: Record<string, unknown> = {}
	for (const [key, value] of Object.entries(obj)) {
		if (!omit.has(key)) out[key] = value
	}
	return out
}

function extractRetryAfterMs(err: unknown): number | null {
	if (!err || typeof err !== 'object') return null
	const rec = err as {
		status?: number
		retry_after?: unknown
		body?: { retry_after?: unknown; code?: unknown }
	}
	const retrySec =
		typeof rec.body?.retry_after === 'number'
			? rec.body.retry_after
			: typeof rec.retry_after === 'number'
				? rec.retry_after
				: null
	if (retrySec != null && Number.isFinite(retrySec) && retrySec > 0) {
		return Math.ceil(retrySec * 1000)
	}
	if (rec.status === 429 || rec.body?.code === 20016) {
		return 1500
	}
	return null
}

function scheduleNextFlush(channelId: string, overrideDelayMs?: number): void {
	const state = queues.get(channelId)
	if (!state) return

	if (state.timer != null) {
		clearTimeout(state.timer)
		state.timer = null
	}

	if (state.items.length === 0) {
		state.nextSendAt = null
		state.sending = false
		queues.delete(channelId)
		notify()
		return
	}

	if (state.sending) return

	const settings = getSettings()
	const cooldownMs =
		overrideDelayMs != null
			? overrideDelayMs
			: readRealSlowmodeCooldown(channelId)
	const delayMs = Math.max(0, cooldownMs) + settings.bufferMs

	state.nextSendAt = Date.now() + delayMs
	state.timer = setTimeout(() => {
		state.timer = null
		void flushNext(channelId)
	}, delayMs)
	notify()
}

async function flushNext(channelId: string): Promise<void> {
	const state = queues.get(channelId)
	if (!state || state.sending || state.items.length === 0) return

	const currentCooldown = readRealSlowmodeCooldown(channelId)
	if (currentCooldown > 150) {
		scheduleNextFlush(channelId, currentCooldown)
		return
	}

	const sendFn = rawSendMessage
	if (!sendFn) {
		clearChannelQueue(channelId)
		return
	}

	const item = state.items[0]
	state.sending = true
	state.nextSendAt = null
	notify()

	const freshOptions = cloneRecordWithoutKeys(item.options, new Set(['nonce']))
	const freshMessage: Record<string, unknown> = {
		...item.message,
		content: item.content,
	}

	flushingChannels.add(channelId)
	try {
		await sendFn(channelId, freshMessage, undefined, freshOptions)
		const currentState = queues.get(channelId)
		if (currentState) {
			const idx = currentState.items.findIndex(x => x.id === item.id)
			if (idx !== -1) currentState.items.splice(idx, 1)
			currentState.sending = false
			if (currentState.items.length > 0) {
				const nextCooldown = Math.max(
					readRealSlowmodeCooldown(channelId),
					getChannelSlowmodeMs(channelId),
				)
				scheduleNextFlush(channelId, nextCooldown)
			} else {
				scheduleNextFlush(channelId)
			}
		}
	} catch (err) {
		const currentState = queues.get(channelId)
		if (currentState) {
			currentState.sending = false
			const retryMs = extractRetryAfterMs(err)
			if (retryMs != null && item.retries < MAX_RETRIES) {
				item.retries++
				scheduleNextFlush(channelId, retryMs)
			} else {
				const idx = currentState.items.findIndex(x => x.id === item.id)
				if (idx !== -1) currentState.items.splice(idx, 1)
				showToast(
					`slowmode-queue-err-${Date.now()}`,
					'Failed to send queued message.',
				)
				scheduleNextFlush(channelId)
			}
		}
	} finally {
		flushingChannels.delete(channelId)
	}
}

export function enqueueMessage(
	channelId: string,
	message: Record<string, unknown>,
	options?: Record<string, unknown>,
): boolean {
	let state = queues.get(channelId)
	if (!state) {
		state = {
			items: [],
			sending: false,
			nextSendAt: null,
			timer: null,
		}
		queues.set(channelId, state)
	}

	if (state.items.length >= MAX_QUEUED_PER_CHANNEL) {
		showToast(
			`slowmode-queue-full-${Date.now()}`,
			`Queue is full (${MAX_QUEUED_PER_CHANNEL} max per channel).`,
		)
		return false
	}

	const content = typeof message.content === 'string' ? message.content : ''
	const item: QueuedMessage = {
		id: `sq-${Date.now()}-${nextItemSeq++}`,
		channelId,
		content,
		message: { ...message },
		options: cloneRecordWithoutKeys(options, new Set(['nonce'])),
		createdAt: Date.now(),
		retries: 0,
	}

	state.items.push(item)

	const cooldownMs = readRealSlowmodeCooldown(channelId)
	if (state.items.length === 1 && !state.sending) {
		scheduleNextFlush(channelId, cooldownMs)
	} else {
		notify()
	}

	const waitText =
		state.nextSendAt != null
			? formatCountdown(state.nextSendAt - Date.now())
			: formatCountdown(cooldownMs)
	const countText =
		state.items.length > 1 ? ` (${state.items.length} in queue)` : ''
	showToast(
		`slowmode-queue-add-${Date.now()}`,
		`Queued message${countText}, sending in ${waitText}.`,
	)

	return true
}

export function cancelQueuedItem(channelId: string, itemId: string): boolean {
	const state = queues.get(channelId)
	if (!state) return false
	const idx = state.items.findIndex(x => x.id === itemId)
	if (idx === -1) return false

	state.items.splice(idx, 1)
	if (state.items.length === 0) {
		if (state.timer != null) {
			clearTimeout(state.timer)
			state.timer = null
		}
		state.nextSendAt = null
		state.sending = false
		queues.delete(channelId)
		notify()
		return true
	}

	if (idx === 0 && !state.sending) {
		scheduleNextFlush(channelId)
	} else {
		notify()
	}
	return true
}

export function clearChannelQueue(channelId: string): number {
	const state = queues.get(channelId)
	if (!state) return 0
	const count = state.items.length
	if (state.timer != null) {
		clearTimeout(state.timer)
		state.timer = null
	}
	queues.delete(channelId)
	notify()
	return count
}

export function clearAllQueues(): void {
	for (const state of queues.values()) {
		if (state.timer != null) {
			clearTimeout(state.timer)
		}
	}
	queues.clear()
	notify()
}

export function useChannelQueue(
	channelId: string | null | undefined,
): ChannelQueueSnapshot {
	const [snap, setSnap] = useState<ChannelQueueSnapshot>(() =>
		getChannelQueueSnapshot(channelId),
	)

	useEffect(() => {
		setSnap(getChannelQueueSnapshot(channelId))
		return subscribeQueue(() => {
			setSnap(getChannelQueueSnapshot(channelId))
		})
	}, [channelId])

	return snap
}

export function useAllQueues(): ChannelQueueSnapshot[] {
	const [snaps, setSnaps] = useState<ChannelQueueSnapshot[]>(() =>
		getAllQueueSnapshots(),
	)

	useEffect(() => {
		setSnaps(getAllQueueSnapshots())
		return subscribeQueue(() => {
			setSnaps(getAllQueueSnapshots())
		})
	}, [])

	return snaps
}
