import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { getModules } from '@valenced/modules/finders'
import { withName } from '@valenced/modules/finders/filters'
import { after, before, instead } from '@valenced/patcher'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { Children, cloneElement, createElement, isValidElement } from 'react'
import { openRawModal } from '../components/RawModal'
import { DefaultSettings } from '../types'
import type { DiscordModules } from '@valenced/discord/types'
import type { JsonStorage } from '@valenced/json-storage'
import type { ComponentType, ReactElement, ReactNode } from 'react'
import type { DiscordMessageLike, Settings } from '../types'

interface MessageSheetProps {
	message?: DiscordMessageLike
	channel?: { id?: string; guild_id?: string }
	[key: string]: unknown
}

interface ActionRowProps {
	key?: string
	label?: string
	message?: string
	variant?: string
	onPress?: () => void
	onPressRow?: () => void
	icon?: ReactElement
	hasIcons?: boolean
	children?: ReactNode
}

const VIEW_RAW_KEY = 'hxraira-view-raw-row'

function getSettings(storage: JsonStorage<Settings>): Settings {
	return {
		...DefaultSettings,
		...(storage.cache as Partial<Settings> | undefined),
	}
}

function closeSheets(): void {
	try {
		const creators = ActionSheetActionCreators as unknown as {
			hideAllActionSheets?: () => void
			hideActionSheet?: () => void
		}
		if (typeof creators.hideAllActionSheets === 'function') {
			creators.hideAllActionSheets()
		} else {
			creators.hideActionSheet?.()
		}
	} catch {}
}

function isActionRow(node: unknown): node is ReactElement<ActionRowProps> {
	if (!isValidElement(node)) return false
	const props = node.props as ActionRowProps | undefined
	if (!props) return false
	const hasLabel =
		typeof props.label === 'string' || typeof props.message === 'string'
	const hasPress =
		typeof props.onPress === 'function' ||
		typeof props.onPressRow === 'function'
	return hasLabel && hasPress
}

function getRowLabel(node: ReactElement<ActionRowProps>): string {
	return (node.props.label ?? node.props.message ?? '').toLowerCase()
}

function treeHasViewRaw(node: unknown): boolean {
	if (!node) return false
	if (Array.isArray(node)) return node.some(treeHasViewRaw)
	if (!isValidElement(node)) return false
	if (node.key === VIEW_RAW_KEY) return true
	const props = node.props as { children?: unknown } | undefined
	return treeHasViewRaw(props?.children)
}

function buildRow(
	template: ReactElement<ActionRowProps>,
	onPress: () => void,
): ReactElement {
	const iconComp = lookupGeneratedIconComponent(
		'EyeIcon',
		'CopyIcon',
		'FileIcon',
		'ChatIcon',
	)
	let icon: ReactElement | undefined

	if (isValidElement(template.props.icon) && iconComp) {
		icon = cloneElement(
			template.props.icon as ReactElement<{
				IconComponent?: DiscordModules.Components.BaseIconImage
			}>,
			{ IconComponent: iconComp },
		)
	} else {
		const RowIcon =
			(
				template.type as unknown as {
					Icon?: ComponentType<{ IconComponent?: unknown }>
				}
			)?.Icon ??
			(
				Design.ActionSheetRow as unknown as {
					Icon?: ComponentType<{ IconComponent?: unknown }>
				}
			)?.Icon
		if (RowIcon && iconComp) {
			icon = createElement(RowIcon, { IconComponent: iconComp })
		} else if (isValidElement(template.props.icon)) {
			icon = template.props.icon
		}
	}

	const rowProps: ActionRowProps = template.props.onPressRow
		? {
				key: VIEW_RAW_KEY,
				message: 'View Raw',
				onPressRow: onPress,
				icon,
			}
		: {
				key: VIEW_RAW_KEY,
				label: 'View Raw',
				onPress,
				icon,
			}

	return createElement(template.type as ComponentType<ActionRowProps>, rowProps)
}

function findTargetGroup(root: ReactNode): {
	target: ReactElement<ActionRowProps> | null
	insertIndex: number
	normalTemplate: ReactElement<ActionRowProps> | null
} {
	const groups: Array<{
		node: ReactElement<ActionRowProps>
		children: ReactNode[]
		rows: Array<{ index: number; row: ReactElement<ActionRowProps> }>
	}> = []

	const collect = (node: ReactNode): void => {
		if (!isValidElement<ActionRowProps>(node)) return
		const children = Children.toArray(node.props.children)
		const rows: Array<{ index: number; row: ReactElement<ActionRowProps> }> = []
		for (let i = 0; i < children.length; i++) {
			const child = children[i]
			if (isActionRow(child)) rows.push({ index: i, row: child })
		}
		if (rows.length > 0) {
			groups.push({ node, children, rows })
		} else if (node.props.children !== undefined) {
			Children.forEach(node.props.children, collect)
		}
	}

	collect(root)
	if (groups.length === 0) {
		return { target: null, insertIndex: -1, normalTemplate: null }
	}

	let normalTemplate: ReactElement<ActionRowProps> | null = null
	for (const group of groups) {
		for (const { row } of group.rows) {
			const isDanger =
				row.props.variant === 'danger' ||
				row.props.variant === 'destructive' ||
				/\b(delete|report)\b/.test(getRowLabel(row))
			if (!isDanger && isValidElement(row.props.icon)) {
				normalTemplate = row
				break
			}
		}
		if (normalTemplate) break
	}

	for (const group of groups) {
		const copyIdMatch = group.rows.find(({ row }) =>
			/copy.*id/i.test(getRowLabel(row)),
		)
		if (copyIdMatch) {
			return {
				target: group.node,
				insertIndex: copyIdMatch.index + 1,
				normalTemplate,
			}
		}
	}

	for (const group of groups) {
		const copyLinkMatch = group.rows.find(({ row }) =>
			/copy.*(link|text)/i.test(getRowLabel(row)),
		)
		if (copyLinkMatch) {
			return {
				target: group.node,
				insertIndex: group.children.length,
				normalTemplate,
			}
		}
	}

	const nonDangerGroups = groups.filter(
		group =>
			!group.rows.every(
				({ row }) =>
					row.props.variant === 'danger' ||
					row.props.variant === 'destructive' ||
					/\b(delete|report)\b/.test(getRowLabel(row)),
			),
	)
	const fallback =
		nonDangerGroups[nonDangerGroups.length - 1] ?? groups[groups.length - 1]
	return {
		target: fallback.node,
		insertIndex: fallback.children.length,
		normalTemplate,
	}
}

function injectIntoTree(root: ReactNode, onPress: () => void): ReactNode {
	if (treeHasViewRaw(root)) return root

	const { target, insertIndex, normalTemplate } = findTargetGroup(root)
	if (!target) return root

	const visit = (node: ReactNode): ReactNode => {
		if (!isValidElement<ActionRowProps>(node)) return node

		if (node === target) {
			const children = Children.toArray(node.props.children)
			const template =
				normalTemplate ??
				children.find(
					child => isActionRow(child) && isValidElement(child.props.icon),
				) ??
				children.find(isActionRow)
			if (!template || !isActionRow(template)) return node

			const row = buildRow(template, onPress)
			const nextChildren = [...children]
			nextChildren.splice(insertIndex, 0, row)
			return cloneElement(node, {}, ...nextChildren)
		}

		if (node.props.children === undefined) return node
		return cloneElement(node, {}, Children.map(node.props.children, visit))
	}

	return visit(root)
}

export function patchMessageActionSheet(
	cleanup: (...fns: Array<() => void>) => void,
	storage: JsonStorage<Settings>,
): void {
	const openForMessage = (props: MessageSheetProps | undefined) => {
		const message = props?.message
		if (!message?.id) return
		closeSheets()
		const settings = getSettings(storage)
		const channelId =
			message.channel_id ?? message.channelId ?? props?.channel?.id
		const guildId =
			message.guild_id ?? message.guildId ?? props?.channel?.guild_id
		setTimeout(() => {
			openRawModal(message, settings, channelId, guildId)
		}, 80)
	}

	cleanup(
		getModules(
			withName('LongPressMessageActionSheet'),
			mod => {
				const target = mod as {
					default?: (props: MessageSheetProps) => ReactNode
				}
				if (typeof target.default !== 'function') return

				cleanup(
					instead(
						target as { default: (props: MessageSheetProps) => ReactNode },
						'default',
						function (args, orig) {
							const tree = Reflect.apply(orig, this, args)
							const settings = getSettings(storage)
							if (!settings.enabled || !args[0]?.message?.id) return tree
							return injectIntoTree(tree, () => openForMessage(args[0]))
						},
					),
				)
			},
			{ returnNamespace: true },
		),
	)

	let unpatchLazySheet: (() => void) | undefined

	const unpatchOpenLazy = before(
		ActionSheetActionCreators,
		'openLazy',
		args => {
			const [sheetPromise, key, rawProps] = args
			if (
				key !== 'MessageLongPressActionSheet' &&
				key !== 'MessageActionSheet'
			) {
				return args
			}

			const settings = getSettings(storage)
			const props = rawProps as MessageSheetProps | undefined
			if (!settings.enabled || !props?.message?.id) return args

			sheetPromise.then(instance => {
				if (
					typeof instance !== 'object' ||
					instance === null ||
					!('default' in instance)
				) {
					return
				}

				const target = instance as {
					default?: (...fnArgs: unknown[]) => ReactNode
				}
				if (typeof target.default !== 'function') return

				unpatchLazySheet?.()
				const unpatch = after(
					target as { default: (...fnArgs: unknown[]) => ReactNode },
					'default',
					tree => injectIntoTree(tree, () => openForMessage(props)),
				)
				unpatchLazySheet = unpatch
				cleanup(unpatch)
			})

			return args
		},
	)

	cleanup(() => {
		unpatchOpenLazy()
		unpatchLazySheet?.()
		unpatchLazySheet = undefined
	})
}
