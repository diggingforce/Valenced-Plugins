import { DefaultSettings } from './types'
import type { DiscordMessageLike, Settings } from './types'

export const QUICK_PURGE_LIMIT = 10
export const COOLDOWN_DURATION_MS = 120_000

const DELETABLE_TYPES = new Set([0, 19, 20])

export interface PacingTracker {
	totalPlanned: number
	deletedCount: number
	cooldownEvery: number
	sinceLastCooldown: number
	cooldownUntil: number
}

export function normalizeSettings(
	raw: Partial<Settings> | undefined,
): Settings {
	const rawPrefix = typeof raw?.prefix === 'string' ? raw.prefix.trim() : ''
	return {
		maxPerRun: raw?.maxPerRun ?? DefaultSettings.maxPerRun,
		confirmAbove: raw?.confirmAbove ?? DefaultSettings.confirmAbove,
		cooldownEvery: raw?.cooldownEvery ?? DefaultSettings.cooldownEvery,
		maxScanPages: raw?.maxScanPages ?? DefaultSettings.maxScanPages,
		allowPrefixTrigger:
			raw?.allowPrefixTrigger ?? DefaultSettings.allowPrefixTrigger,
		prefix: rawPrefix || DefaultSettings.prefix,
	}
}

export function isDeletableOwnMessage(
	message: DiscordMessageLike | undefined,
	currentUserId: string,
): boolean {
	if (!message?.id || !currentUserId) return false
	if (message.author?.id !== currentUserId) return false
	const msgType = message.type ?? 0
	return DELETABLE_TYPES.has(msgType)
}

function randomBetween(
	minMs: number,
	maxMs: number,
	rand: () => number,
): number {
	return Math.round(minMs + rand() * (maxMs - minMs))
}

export function createPacingTracker(
	totalPlanned: number,
	cooldownEvery: number,
): PacingTracker {
	return {
		totalPlanned,
		deletedCount: 0,
		cooldownEvery: Math.max(10, cooldownEvery),
		sinceLastCooldown: 0,
		cooldownUntil: 0,
	}
}

export function nextDeleteDelay(
	tracker: PacingTracker,
	now = Date.now(),
	rand: () => number = Math.random,
): { delayMs: number; enteredCooldown: boolean; inCooldown: boolean } {
	tracker.deletedCount++

	if (tracker.totalPlanned <= QUICK_PURGE_LIMIT) {
		return {
			delayMs: randomBetween(1000, 1500, rand),
			enteredCooldown: false,
			inCooldown: false,
		}
	}

	let enteredCooldown = false
	if (tracker.cooldownUntil > now) {
		return {
			delayMs: randomBetween(3000, 5000, rand),
			enteredCooldown: false,
			inCooldown: true,
		}
	}

	if (tracker.cooldownUntil > 0 && now >= tracker.cooldownUntil) {
		tracker.cooldownUntil = 0
		tracker.sinceLastCooldown = 0
	}

	tracker.sinceLastCooldown++
	if (tracker.sinceLastCooldown >= tracker.cooldownEvery) {
		tracker.cooldownUntil = now + COOLDOWN_DURATION_MS
		tracker.sinceLastCooldown = 0
		enteredCooldown = true
		return {
			delayMs: randomBetween(3000, 5000, rand),
			enteredCooldown,
			inCooldown: true,
		}
	}

	return {
		delayMs: randomBetween(1500, 3000, rand),
		enteredCooldown: false,
		inCooldown: false,
	}
}

export function estimateDurationText(
	count: number,
	cooldownEvery: number,
): string {
	if (count <= 1) return 'about 1 second'
	const avgDelay = count <= QUICK_PURGE_LIMIT ? 1.25 : 2.25
	let seconds = (count - 1) * avgDelay
	if (count > QUICK_PURGE_LIMIT && count > cooldownEvery) {
		const cycles = Math.floor(count / cooldownEvery)
		seconds += cycles * 45
	}
	const rounded = Math.ceil(seconds)
	if (rounded < 60) return `about ${rounded} seconds`
	const mins = Math.floor(rounded / 60)
	const rem = rounded % 60
	return rem > 0 ? `about ${mins}m ${rem}s` : `about ${mins}m`
}

export type PrefixCommandResult =
	{ kind: 'purge'; count: number } | { kind: 'stop' } | null

export function parsePrefixPurge(
	content: string,
	prefix: string,
): PrefixCommandResult {
	const trimmed = content.trim()
	if (!prefix || !trimmed.startsWith(prefix)) return null

	const body = trimmed.slice(prefix.length).trim()
	const stopMatch = /^purge[\s-]+stop$/i.exec(body)
	if (stopMatch) return { kind: 'stop' }

	const countMatch = /^purge\s+(\d+)$/i.exec(body)
	if (!countMatch) return null
	const count = Number.parseInt(countMatch[1], 10)
	if (!Number.isFinite(count) || count <= 0) return null
	return { kind: 'purge', count }
}
