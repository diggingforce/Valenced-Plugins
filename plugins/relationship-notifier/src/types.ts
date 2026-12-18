export type RelationshipEventKind =
	| 'friend_removed'
	| 'request_canceled'
	| 'guild_removed'
	| 'group_removed'
	| 'group_member_left'

export interface RelationshipEvent {
	id: string
	kind: RelationshipEventKind
	targetId: string
	name: string
	detail?: string
	avatarUrl?: string
	timestamp: number
}

export interface Settings {
	showToasts: boolean
	notifyFriendRemoved: boolean
	notifyRequestCanceled: boolean
	notifyGuildRemoved: boolean
	notifyGroupRemoved: boolean
	notifyGroupMemberLeft: boolean
	history: RelationshipEvent[]
}

export const DefaultSettings: Settings = {
	showToasts: true,
	notifyFriendRemoved: true,
	notifyRequestCanceled: false,
	notifyGuildRemoved: true,
	notifyGroupRemoved: true,
	notifyGroupMemberLeft: false,
	history: [],
}

export const MAX_HISTORY = 50
