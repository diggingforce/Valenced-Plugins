export type RelationshipEventKind =
	| 'friend_removed'
	| 'request_canceled'
	| 'guild_removed'
	| 'group_removed'
	| 'group_member_left'

export type AlertStyle = 'discord' | 'toast' | 'off'

export interface RelationshipEvent {
	id: string
	kind: RelationshipEventKind
	targetId: string
	name: string
	detail?: string
	avatarUrl?: string
	avatarDecorationAsset?: string
	seen?: boolean
	timestamp: number
}

export interface Settings {
	alertStyle: AlertStyle
	playSound: boolean
	toastDurationMs: number
	showToasts?: boolean
	notifyFriendRemoved: boolean
	notifyRequestCanceled: boolean
	notifyGuildRemoved: boolean
	notifyGroupRemoved: boolean
	notifyGroupMemberLeft: boolean
	history: RelationshipEvent[]
}

export const TOAST_DURATION_STEPS = [3000, 5000, 8000] as const

export const DefaultSettings: Settings = {
	alertStyle: 'discord',
	playSound: true,
	toastDurationMs: 5000,
	notifyFriendRemoved: true,
	notifyRequestCanceled: false,
	notifyGuildRemoved: true,
	notifyGroupRemoved: true,
	notifyGroupMemberLeft: false,
	history: [],
}

export const MAX_HISTORY = 50
