import { onFluxEventDispatched, Stores } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { before } from '@valenced/patcher'
import {
	appendEvent,
	getGroupIconUrl,
	getGuildIconUrl,
	getUserAvatarUrl,
	normalizeSettings,
} from './log'
import { patchNotificationsTab } from './notificationsTab'
import { initNotifications, notifyRelationshipEvent } from './notify'
import type { PluginApiWithToasts } from './notify'
import type {
	RelationshipEvent,
	RelationshipEventKind,
	Settings,
} from './types'

interface UserLike {
	id?: string
	username?: string
	globalName?: string
	global_name?: string
	avatar?: string
	avatarDecorationData?: { asset?: string } | null
}

interface GuildLike {
	id?: string
	name?: string
	icon?: string
}

interface ChannelLike {
	id?: string
	type?: number
	name?: string
	icon?: string
	recipients?: string[]
	rawRecipients?: UserLike[]
}

interface UserStoreLike {
	getUser?: (id: string) => UserLike | undefined
	getCurrentUser?: () => UserLike | undefined
}

interface GuildStoreLike {
	getGuild?: (id: string) => GuildLike | undefined
	getGuilds?: () => Record<string, GuildLike> | undefined
}

interface ChannelStoreLike {
	getChannel?: (id: string) => ChannelLike | undefined
	getMutablePrivateChannels?: () => Record<string, ChannelLike> | undefined
}

interface RelationshipStoreLike {
	getRelationshipType?: (id: string) => number | undefined
}

interface RelationshipActions {
	removeRelationship: (userId: string, ...rest: unknown[]) => unknown
	addRelationship: (...args: unknown[]) => unknown
}

interface GuildLeaveActions {
	leaveGuild: (guildId: string, ...rest: unknown[]) => unknown
}

interface GuildDeleteActions {
	deleteGuild: (guildId: string, ...rest: unknown[]) => unknown
}

interface PrivateChannelActions {
	closePrivateChannel: (channelId: string, ...rest: unknown[]) => unknown
}

interface RecipientActions {
	removeRecipient: (
		channelId: string,
		userId: string,
		...rest: unknown[]
	) => unknown
}

const RELATIONSHIP_FRIEND = 1
const RELATIONSHIP_INCOMING_REQUEST = 3
const GROUP_DM_TYPE = 3
const MANUAL_ACTION_TTL_MS = 6000

function formatUserLabel(
	user: UserLike | undefined,
	fallbackId: string,
): string {
	if (!user) return fallbackId
	const display = user.globalName ?? user.global_name ?? user.username
	if (!display) return fallbackId
	if (user.username && display !== user.username) {
		return `${display} (@${user.username})`
	}
	return display
}

function getGroupName(
	channel: ChannelLike | undefined,
	channelId: string,
): string {
	if (!channel) return `Group (${channelId})`
	if (channel.name?.trim()) return channel.name.trim()

	const userStore = Stores?.UserStore as unknown as UserStoreLike | undefined
	const names: string[] = []
	if (Array.isArray(channel.rawRecipients)) {
		for (const u of channel.rawRecipients) {
			const n = u.globalName ?? u.global_name ?? u.username
			if (n) names.push(n)
		}
	} else if (Array.isArray(channel.recipients)) {
		for (const uid of channel.recipients) {
			const u = userStore?.getUser?.(uid)
			const n = u?.globalName ?? u?.global_name ?? u?.username
			if (n) names.push(n)
		}
	}

	return names.length > 0
		? names.slice(0, 3).join(', ')
		: `Group (${channelId})`
}

export function startTracking(api: PluginApiWithToasts): void {
	const { cleanup, jsonStorage: storage } = api

	initNotifications(cleanup)
	patchNotificationsTab(cleanup, storage)

	const manualFriends = new Map<string, number>()
	const manualGuilds = new Map<string, number>()
	const manualGroups = new Map<string, number>()
	const manualKicks = new Map<string, number>()

	const guildCache = new Map<string, { name: string; icon?: string }>()
	const groupCache = new Map<string, { name: string; icon?: string }>()

	const markManual = (map: Map<string, number>, key: string | undefined) => {
		if (!key) return
		map.set(key, Date.now() + MANUAL_ACTION_TTL_MS)
	}

	const consumeManual = (
		map: Map<string, number>,
		key: string | undefined,
	): boolean => {
		if (!key) return false
		const until = map.get(key)
		if (until === undefined) return false
		map.delete(key)
		return Date.now() <= until
	}

	const seedCaches = () => {
		try {
			const guildStore = Stores?.GuildStore as unknown as
				| GuildStoreLike
				| undefined
			const guilds = guildStore?.getGuilds?.()
			if (guilds) {
				for (const [id, guild] of Object.entries(guilds)) {
					if (guild?.name) {
						guildCache.set(id, { name: guild.name, icon: guild.icon })
					}
				}
			}
		} catch {}

		try {
			const chStore = Stores?.ChannelStore as unknown as
				| ChannelStoreLike
				| undefined
			const priv = chStore?.getMutablePrivateChannels?.()
			if (priv) {
				for (const [id, ch] of Object.entries(priv)) {
					if (ch?.type === GROUP_DM_TYPE) {
						groupCache.set(id, { name: getGroupName(ch, id), icon: ch.icon })
					}
				}
			}
		} catch {}
	}
	seedCaches()

	const recordEvent = (
		kind: RelationshipEventKind,
		targetId: string,
		name: string,
		detail?: string,
		avatarUrl?: string,
		avatarDecorationAsset?: string,
	) => {
		const settings = normalizeSettings(
			storage.cache as Partial<Settings> | undefined,
		)

		const event: RelationshipEvent = {
			id: `${kind}-${targetId}-${Date.now()}`,
			kind,
			targetId,
			name,
			detail,
			avatarUrl,
			avatarDecorationAsset,
			seen: false,
			timestamp: Date.now(),
		}

		notifyRelationshipEvent(event, settings, api)

		const nextHistory = appendEvent(settings.history, event)
		void storage.set({ ...settings, history: nextHistory }, true)
	}

	cleanup(
		getModules(
			withProps<RelationshipActions>('removeRelationship', 'addRelationship'),
			actions => {
				cleanup(
					before(actions, 'removeRelationship', args => {
						markManual(manualFriends, args[0])
						return args
					}),
				)
			},
		),
		getModules(withProps<GuildLeaveActions>('leaveGuild'), actions => {
			cleanup(
				before(actions, 'leaveGuild', args => {
					markManual(manualGuilds, args[0])
					return args
				}),
			)
		}),
		getModules(withProps<GuildDeleteActions>('deleteGuild'), actions => {
			cleanup(
				before(actions, 'deleteGuild', args => {
					markManual(manualGuilds, args[0])
					return args
				}),
			)
		}),
		getModules(
			withProps<PrivateChannelActions>('closePrivateChannel'),
			actions => {
				cleanup(
					before(actions, 'closePrivateChannel', args => {
						markManual(manualGroups, args[0])
						return args
					}),
				)
			},
		),
		getModules(withProps<RecipientActions>('removeRecipient'), actions => {
			cleanup(
				before(actions, 'removeRecipient', args => {
					markManual(manualKicks, `${args[0]}:${args[1]}`)
					return args
				}),
			)
		}),
	)

	cleanup(
		onFluxEventDispatched<{ guild?: GuildLike }>('GUILD_CREATE', payload => {
			try {
				if (payload.guild?.id && payload.guild.name) {
					guildCache.set(payload.guild.id, {
						name: payload.guild.name,
						icon: payload.guild.icon,
					})
				}
			} catch {}
			return payload
		}),
		onFluxEventDispatched<{ guild?: GuildLike }>('GUILD_UPDATE', payload => {
			try {
				if (payload.guild?.id && payload.guild.name) {
					guildCache.set(payload.guild.id, {
						name: payload.guild.name,
						icon: payload.guild.icon,
					})
				}
			} catch {}
			return payload
		}),
		onFluxEventDispatched<{ channel?: ChannelLike }>(
			'CHANNEL_CREATE',
			payload => {
				try {
					const ch = payload.channel
					if (ch?.id && ch.type === GROUP_DM_TYPE) {
						groupCache.set(ch.id, {
							name: getGroupName(ch, ch.id),
							icon: ch.icon,
						})
					}
				} catch {}
				return payload
			},
		),
		onFluxEventDispatched<{ channel?: ChannelLike }>(
			'CHANNEL_UPDATE',
			payload => {
				try {
					const ch = payload.channel
					if (ch?.id && ch.type === GROUP_DM_TYPE) {
						groupCache.set(ch.id, {
							name: getGroupName(ch, ch.id),
							icon: ch.icon,
						})
					}
				} catch {}
				return payload
			},
		),
		onFluxEventDispatched<{
			relationship?: { id?: string; type?: number }
		}>('RELATIONSHIP_REMOVE', payload => {
			try {
				const rel = payload.relationship
				const userId = rel?.id
				if (!userId) return payload
				if (consumeManual(manualFriends, userId)) return payload

				const settings = normalizeSettings(
					storage.cache as Partial<Settings> | undefined,
				)

				const relStore = Stores?.RelationshipStore as unknown as
					| RelationshipStoreLike
					| undefined
				const prevType = rel?.type ?? relStore?.getRelationshipType?.(userId)

				const userStore = Stores?.UserStore as unknown as
					| UserStoreLike
					| undefined
				const user = userStore?.getUser?.(userId)
				const label = formatUserLabel(user, userId)
				const avatar = getUserAvatarUrl(userId, user?.avatar)
				const decoAsset = user?.avatarDecorationData?.asset

				if (prevType === RELATIONSHIP_FRIEND && settings.notifyFriendRemoved) {
					recordEvent(
						'friend_removed',
						userId,
						label,
						undefined,
						avatar,
						decoAsset,
					)
				} else if (
					prevType === RELATIONSHIP_INCOMING_REQUEST &&
					settings.notifyRequestCanceled
				) {
					recordEvent(
						'request_canceled',
						userId,
						label,
						undefined,
						avatar,
						decoAsset,
					)
				}
			} catch {}
			return payload
		}),
		onFluxEventDispatched<{
			guild?: { id?: string; unavailable?: boolean }
		}>('GUILD_DELETE', payload => {
			try {
				const guild = payload.guild
				if (!guild?.id || guild.unavailable) return payload
				if (consumeManual(manualGuilds, guild.id)) return payload

				const settings = normalizeSettings(
					storage.cache as Partial<Settings> | undefined,
				)
				if (!settings.notifyGuildRemoved) return payload

				const guildStore = Stores?.GuildStore as unknown as
					| GuildStoreLike
					| undefined
				const liveGuild = guildStore?.getGuild?.(guild.id)
				const cached = guildCache.get(guild.id)
				const name = liveGuild?.name ?? cached?.name ?? `Server (${guild.id})`
				const icon = getGuildIconUrl(guild.id, liveGuild?.icon ?? cached?.icon)

				guildCache.delete(guild.id)
				recordEvent('guild_removed', guild.id, name, undefined, icon)
			} catch {}
			return payload
		}),
		onFluxEventDispatched<{ channel?: ChannelLike }>(
			'CHANNEL_DELETE',
			payload => {
				try {
					const ch = payload.channel
					if (!ch?.id || ch.type !== GROUP_DM_TYPE) return payload
					if (consumeManual(manualGroups, ch.id)) return payload

					const settings = normalizeSettings(
						storage.cache as Partial<Settings> | undefined,
					)
					if (!settings.notifyGroupRemoved) return payload

					const chStore = Stores?.ChannelStore as unknown as
						| ChannelStoreLike
						| undefined
					const live = chStore?.getChannel?.(ch.id)
					const cached = groupCache.get(ch.id)
					const name = cached?.name ?? getGroupName(live ?? ch, ch.id)
					const icon = getGroupIconUrl(
						ch.id,
						live?.icon ?? ch.icon ?? cached?.icon,
					)

					groupCache.delete(ch.id)
					recordEvent('group_removed', ch.id, name, undefined, icon)
				} catch {}
				return payload
			},
		),
		onFluxEventDispatched<{
			channelId?: string
			user?: UserLike
		}>('CHANNEL_RECIPIENT_REMOVE', payload => {
			try {
				const channelId = payload.channelId
				const user = payload.user
				const userId = user?.id
				if (!channelId || !userId) return payload

				const userStore = Stores?.UserStore as unknown as
					| UserStoreLike
					| undefined
				const currentId = userStore?.getCurrentUser?.()?.id
				if (currentId && userId === currentId) return payload
				if (consumeManual(manualKicks, `${channelId}:${userId}`)) return payload

				const settings = normalizeSettings(
					storage.cache as Partial<Settings> | undefined,
				)
				if (!settings.notifyGroupMemberLeft) return payload

				const chStore = Stores?.ChannelStore as unknown as
					| ChannelStoreLike
					| undefined
				const channel = chStore?.getChannel?.(channelId)
				const groupName =
					groupCache.get(channelId)?.name ?? getGroupName(channel, channelId)

				const fullUser = userStore?.getUser?.(userId) ?? user
				const label = formatUserLabel(fullUser, userId)
				const avatar = getUserAvatarUrl(userId, fullUser?.avatar)
				const decoAsset = fullUser?.avatarDecorationData?.asset

				recordEvent(
					'group_member_left',
					userId,
					label,
					groupName,
					avatar,
					decoAsset,
				)
			} catch {}
			return payload
		}),
	)
}
