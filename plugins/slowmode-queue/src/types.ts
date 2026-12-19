export interface Settings {
	showToasts: boolean
	bufferMs: number
}

export const DefaultSettings: Settings = {
	showToasts: true,
	bufferMs: 500,
}

export const MAX_QUEUED_PER_CHANNEL = 10
export const BUFFER_MS_STEPS = [250, 500, 1000, 2000, 3000, 5000] as const

export interface QueuedMessage {
	id: string
	channelId: string
	content: string
	message: Record<string, unknown>
	options?: Record<string, unknown>
	createdAt: number
	retries: number
}

export interface ChannelQueueSnapshot {
	channelId: string
	items: QueuedMessage[]
	sending: boolean
	nextSendAt: number | null
}

export function normalizeSettings(raw?: Partial<Settings>): Settings {
	const bufferMs =
		typeof raw?.bufferMs === 'number' &&
		Number.isFinite(raw.bufferMs) &&
		raw.bufferMs >= 0
			? Math.min(5000, Math.round(raw.bufferMs))
			: DefaultSettings.bufferMs

	return {
		showToasts: raw?.showToasts ?? DefaultSettings.showToasts,
		bufferMs,
	}
}
