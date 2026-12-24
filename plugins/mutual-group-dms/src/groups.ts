import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Stores } from '@valenced/discord/flux'
import { lookupModule } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import type { MutualGroupDM } from './types'

const GROUP_DM_TYPE = 3

interface RawRecipientLike {
	id?: string
	username?: string
	global_name?: string | null
	globalName?: string | null
}

interface ChannelLike {
	id?: string
	type?: number
	name?: string | null
	icon?: string | null
	recipients?: string[]
	rawRecipients?: RawRecipientLike[]
}

interface ChannelStoreLike {
	getSortedPrivateChannels?: () => ChannelLike[]
}

interface UserLike {
	id?: string
	username?: string
	globalName?: string | null
}

interface UserStoreLike {
	getCurrentUser?: () => UserLike | undefined
	getUser?: (id: string) => UserLike | undefined
}

interface RelationshipStoreLike {
	getNickname?: (id: string) => string | null | undefined
}

interface ChannelSelectModule {
	selectPrivateChannel?: (channelId: string) => void
}

interface NavigationModule {
	transitionTo?: (path: string) => void
}

function resolveUserDisplayName(
	id: string,
	rawMap: Map<string, RawRecipientLike>,
): string {
	try {
		const relStore = Stores.RelationshipStore as
			| RelationshipStoreLike
			| undefined
		const nick = relStore?.getNickname?.(id)
		if (nick) return nick
	} catch {}

	try {
		const userStore = Stores.UserStore as UserStoreLike | undefined
		const user = userStore?.getUser?.(id)
		if (user?.globalName) return user.globalName
		if (user?.username) return user.username
	} catch {}

	const raw = rawMap.get(id)
	if (raw?.globalName) return raw.globalName
	if (raw?.global_name) return raw.global_name
	if (raw?.username) return raw.username
	return id
}

export function getCurrentUserId(): string | null {
	try {
		const userStore = Stores.UserStore as UserStoreLike | undefined
		return userStore?.getCurrentUser?.()?.id ?? null
	} catch {
		return null
	}
}

export function getMutualGroupDMs(
	targetUserId: string | null | undefined,
): MutualGroupDM[] {
	if (!targetUserId) return []
	const me = getCurrentUserId()
	if (me && targetUserId === me) return []

	let channels: ChannelLike[] = []
	try {
		const chStore = Stores.ChannelStore as ChannelStoreLike | undefined
		channels = chStore?.getSortedPrivateChannels?.() ?? []
	} catch {
		return []
	}

	const results: MutualGroupDM[] = []

	for (const ch of channels) {
		if (!ch?.id || ch.type !== GROUP_DM_TYPE) continue

		const rawMap = new Map<string, RawRecipientLike>()
		const recipientIds = new Set<string>()

		if (Array.isArray(ch.recipients)) {
			for (const id of ch.recipients) {
				if (typeof id === 'string' && id) recipientIds.add(id)
			}
		}
		if (Array.isArray(ch.rawRecipients)) {
			for (const r of ch.rawRecipients) {
				if (r?.id) {
					recipientIds.add(r.id)
					rawMap.set(r.id, r)
				}
			}
		}

		if (!recipientIds.has(targetUserId)) continue

		const otherIds = [...recipientIds].filter(id => id !== me)
		const names = otherIds.map(id => resolveUserDisplayName(id, rawMap))
		const fallbackName = names.length > 0 ? names.join(', ') : 'Unnamed Group'
		const trimmedName = typeof ch.name === 'string' ? ch.name.trim() : ''

		const iconUrl =
			typeof ch.icon === 'string' && ch.icon
				? `https://cdn.discordapp.com/channel-icons/${ch.id}/${ch.icon}.png?size=64`
				: null

		const includesMe = me != null && recipientIds.has(me)
		const memberCount = includesMe ? recipientIds.size : recipientIds.size + 1

		results.push({
			id: ch.id,
			name: trimmedName || fallbackName,
			iconUrl,
			memberCount,
			memberNames: names.slice(0, 4).join(', '),
		})
	}

	return results
}

export function formatMutualGroupsLabel(count: number): string {
	return `${count} Mutual ${count === 1 ? 'Group' : 'Groups'}`
}

export function openGroupDM(channelId: string): void {
	try {
		ActionSheetActionCreators.hideAllActionSheets?.()
	} catch {
		try {
			ActionSheetActionCreators.hideActionSheet?.()
		} catch {}
	}

	setTimeout(() => {
		try {
			const [mod] = lookupModule(
				withProps<ChannelSelectModule>('selectPrivateChannel'),
			)
			if (typeof mod?.selectPrivateChannel === 'function') {
				mod.selectPrivateChannel(channelId)
				return
			}
		} catch {}

		try {
			const [nav] = lookupModule(withProps<NavigationModule>('transitionTo'))
			nav?.transitionTo?.(`/channels/@me/${channelId}`)
		} catch {}
	}, 60)
}
