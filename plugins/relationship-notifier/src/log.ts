import { DefaultSettings, MAX_HISTORY, TOAST_DURATION_STEPS } from './types'
import type {
	AlertStyle,
	RelationshipEvent,
	RelationshipEventKind,
	Settings,
} from './types'

function normalizeAlertStyle(raw: Partial<Settings> | undefined): AlertStyle {
	if (
		raw?.alertStyle === 'discord' ||
		raw?.alertStyle === 'toast' ||
		raw?.alertStyle === 'off'
	) {
		return raw.alertStyle
	}
	if (raw?.showToasts === false) return 'off'
	return DefaultSettings.alertStyle
}

function normalizeDuration(value: number | undefined): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		return DefaultSettings.toastDurationMs
	}
	let best: number = TOAST_DURATION_STEPS[0]
	for (const step of TOAST_DURATION_STEPS) {
		if (Math.abs(step - value) < Math.abs(best - value)) {
			best = step
		}
	}
	return best
}

export function normalizeSettings(
	raw: Partial<Settings> | undefined,
): Settings {
	return {
		alertStyle: normalizeAlertStyle(raw),
		playSound: raw?.playSound ?? DefaultSettings.playSound,
		toastDurationMs: normalizeDuration(raw?.toastDurationMs),
		notifyFriendRemoved:
			raw?.notifyFriendRemoved ?? DefaultSettings.notifyFriendRemoved,
		notifyRequestCanceled:
			raw?.notifyRequestCanceled ?? DefaultSettings.notifyRequestCanceled,
		notifyGuildRemoved:
			raw?.notifyGuildRemoved ?? DefaultSettings.notifyGuildRemoved,
		notifyGroupRemoved:
			raw?.notifyGroupRemoved ?? DefaultSettings.notifyGroupRemoved,
		notifyGroupMemberLeft:
			raw?.notifyGroupMemberLeft ?? DefaultSettings.notifyGroupMemberLeft,
		history: Array.isArray(raw?.history) ? raw.history : [],
	}
}

export function formatEventMessage(event: RelationshipEvent): string {
	switch (event.kind) {
		case 'friend_removed':
			return `${event.name} removed you as a friend`
		case 'request_canceled':
			return `${event.name} canceled their friend request`
		case 'guild_removed':
			return `You were removed from ${event.name}`
		case 'group_removed':
			return `You were removed from group ${event.name}`
		case 'group_member_left':
			return event.detail
				? `${event.name} left ${event.detail}`
				: `${event.name} left a group DM`
	}
}

export function formatEventSubtitle(event: RelationshipEvent): string {
	switch (event.kind) {
		case 'friend_removed':
			return 'Removed you as a friend'
		case 'request_canceled':
			return 'Canceled their friend request'
		case 'guild_removed':
			return 'Removed you from this server'
		case 'group_removed':
			return 'Removed you from this group DM'
		case 'group_member_left':
			return event.detail ? `Left ${event.detail}` : 'Left a group DM'
	}
}

export function isUserEvent(kind: RelationshipEventKind): boolean {
	return (
		kind === 'friend_removed' ||
		kind === 'request_canceled' ||
		kind === 'group_member_left'
	)
}

export function getEventIconName(kind: RelationshipEventKind): string {
	switch (kind) {
		case 'friend_removed':
		case 'request_canceled':
			return 'UserIcon'
		case 'guild_removed':
			return 'ServerIcon'
		case 'group_removed':
		case 'group_member_left':
			return 'ChatDotsIcon'
	}
}

export function formatRelativeTime(
	timestamp: number,
	now = Date.now(),
): string {
	const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000))
	if (diffSec < 60) return 'just now'
	const diffMin = Math.floor(diffSec / 60)
	if (diffMin < 60) return `${diffMin}m ago`
	const diffHr = Math.floor(diffMin / 60)
	if (diffHr < 24) return `${diffHr}h ago`
	const diffDay = Math.floor(diffHr / 24)
	if (diffDay < 30) return `${diffDay}d ago`
	return new Date(timestamp).toLocaleDateString()
}

export function appendEvent(
	history: RelationshipEvent[],
	event: RelationshipEvent,
): RelationshipEvent[] {
	const next = [event, ...history]
	return next.length > MAX_HISTORY ? next.slice(0, MAX_HISTORY) : next
}

export function getUserAvatarUrl(
	userId: string | undefined,
	avatarHash: string | undefined,
): string | undefined {
	if (!userId || !avatarHash) return undefined
	const ext = avatarHash.startsWith('a_') ? 'gif' : 'png'
	return `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.${ext}?size=64`
}

export function getGuildIconUrl(
	guildId: string | undefined,
	iconHash: string | undefined,
): string | undefined {
	if (!guildId || !iconHash) return undefined
	const ext = iconHash.startsWith('a_') ? 'gif' : 'png'
	return `https://cdn.discordapp.com/icons/${guildId}/${iconHash}.${ext}?size=64`
}

export function getGroupIconUrl(
	channelId: string | undefined,
	iconHash: string | undefined,
): string | undefined {
	if (!channelId || !iconHash) return undefined
	return `https://cdn.discordapp.com/channel-icons/${channelId}/${iconHash}.png?size=64`
}

export function getAvatarDecorationUrl(
	asset: string | undefined,
): string | undefined {
	if (!asset) return undefined
	return `https://cdn.discordapp.com/avatar-decoration-presets/${asset}.png?size=96&passthrough=false`
}
