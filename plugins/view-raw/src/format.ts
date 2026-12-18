import type { DiscordMessageLike } from './types'

const DISCORD_EPOCH = 1420070400000n

export function decodeSnowflake(id: string | undefined): Date | null {
	if (!id || !/^\d{15,22}$/.test(id)) return null
	try {
		const ms = Number((BigInt(id) >> 22n) + DISCORD_EPOCH)
		const date = new Date(ms)
		return Number.isNaN(date.getTime()) ? null : date
	} catch {
		return null
	}
}

function formatDate(value: unknown): string | undefined {
	if (!value) return undefined
	if (value instanceof Date) {
		return Number.isNaN(value.getTime()) ? undefined : value.toISOString()
	}
	if (typeof value === 'string' || typeof value === 'number') {
		const d = new Date(value)
		return Number.isNaN(d.getTime()) ? String(value) : d.toISOString()
	}
	if (typeof value === 'object' && 'toISOString' in value) {
		try {
			return (value as { toISOString(): string }).toISOString()
		} catch {}
	}
	return undefined
}

export function formatMessageDetails(
	message: DiscordMessageLike,
	fallbackChannelId?: string,
	fallbackGuildId?: string,
): string {
	const lines: string[] = []
	const created = decodeSnowflake(message.id)
	const edited = formatDate(message.editedTimestamp ?? message.edited_timestamp)
	const channelId = message.channel_id ?? message.channelId ?? fallbackChannelId
	const guildId = message.guild_id ?? message.guildId ?? fallbackGuildId

	lines.push(`Message ID: ${message.id}`)
	if (created) {
		lines.push(`Created (UTC): ${created.toISOString()}`)
		lines.push(`Created (Local): ${created.toLocaleString()}`)
		lines.push(`Unix Timestamp: ${Math.floor(created.getTime() / 1000)}`)
	}
	if (edited) {
		lines.push(`Edited (UTC): ${edited}`)
	}

	if (message.author) {
		const display =
			message.author.globalName ??
			message.author.global_name ??
			message.author.username ??
			'Unknown'
		const handle = message.author.username
			? `@${message.author.username}`
			: undefined
		lines.push(
			handle && display !== message.author.username
				? `Author: ${display} (${handle})`
				: `Author: ${display}`,
		)
		if (message.author.id) {
			lines.push(`Author ID: ${message.author.id}`)
			const authorCreated = decodeSnowflake(message.author.id)
			if (authorCreated) {
				lines.push(`Account Created: ${authorCreated.toISOString()}`)
			}
		}
	}

	if (channelId) lines.push(`Channel ID: ${channelId}`)
	if (guildId) lines.push(`Guild ID: ${guildId}`)

	if (message.messageReference?.message_id) {
		lines.push(`Reply To Message ID: ${message.messageReference.message_id}`)
	}

	const attachmentCount = message.attachments?.length ?? 0
	const embedCount = message.embeds?.length ?? 0
	const stickerCount =
		(message.stickerItems?.length ?? 0) + (message.stickers?.length ?? 0)

	lines.push(`Content Length: ${message.content?.length ?? 0} chars`)
	lines.push(`Attachments: ${attachmentCount}`)
	lines.push(`Embeds: ${embedCount}`)
	if (stickerCount > 0) lines.push(`Stickers: ${stickerCount}`)
	if (typeof message.flags === 'number') lines.push(`Flags: ${message.flags}`)

	if (message.attachments && message.attachments.length > 0) {
		lines.push('')
		lines.push('Attachment URLs:')
		for (const att of message.attachments) {
			if (att.url)
				lines.push(`- ${att.filename ?? att.id ?? 'file'}: ${att.url}`)
		}
	}

	return lines.join('\n')
}

export function formatMessageJson(
	message: DiscordMessageLike,
	compact: boolean,
): string {
	const seen = new WeakSet<object>()
	try {
		return JSON.stringify(
			message,
			(_key, value: unknown) => {
				if (typeof value === 'bigint') return value.toString()
				if (typeof value === 'function') return undefined
				if (typeof value === 'object' && value !== null) {
					if (seen.has(value)) return '[Circular]'
					seen.add(value)
				}
				return value
			},
			compact ? undefined : 2,
		)
	} catch (err) {
		return `Failed to serialize message: ${String(err)}`
	}
}
