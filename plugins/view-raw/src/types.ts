export type RawTab = 'content' | 'details' | 'json'

export interface Settings {
	enabled: boolean
	defaultTab: RawTab
	compactJson: boolean
}

export const DefaultSettings: Settings = {
	enabled: true,
	defaultTab: 'content',
	compactJson: false,
}

export interface DiscordAttachmentLike {
	id?: string
	filename?: string
	url?: string
	size?: number
	content_type?: string
}

export interface DiscordUserLike {
	id?: string
	username?: string
	globalName?: string
	global_name?: string
	discriminator?: string
	bot?: boolean
}

export interface DiscordMessageLike {
	id: string
	channel_id?: string
	channelId?: string
	guild_id?: string
	guildId?: string
	content?: string
	author?: DiscordUserLike
	timestamp?: unknown
	editedTimestamp?: unknown
	edited_timestamp?: unknown
	attachments?: DiscordAttachmentLike[]
	embeds?: unknown[]
	stickers?: unknown[]
	stickerItems?: unknown[]
	messageReference?: {
		message_id?: string
		channel_id?: string
		guild_id?: string
	}
	flags?: number
	type?: number
	[key: string]: unknown
}
