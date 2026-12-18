import { getAssetIdByName } from '@valenced/assets'
import { Design } from '@valenced/discord/design'
import { getModuleWithImportedPath } from '@valenced/discord/utils/modules/finders'
import { getModules, lookupModule } from '@valenced/modules/finders'
import {
	createFilterGenerator,
	FilterScopes,
	withProps,
} from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { Fragment, isValidElement } from 'react'
import { normalizeSettings } from '../types'
import {
	disconnectVoice,
	openSoundboardSheet,
	toggleSelfDeaf,
	toggleSelfMute,
	useVoiceState,
} from '../voice'
import type { JsonStorage } from '@valenced/json-storage'
import type { Filter, FilterGenerator } from '@valenced/modules/finders/filters'
import type { PluginApi } from '@valenced/plugins/types'
import type {
	ComponentProps,
	ComponentType,
	FC,
	MemoExoticComponent,
	ReactElement,
	ReactNode,
} from 'react'
import type { Settings } from '../types'

const { IconButton } = Design

interface YouBarNotifProps {
	hasNameplate?: boolean
}

type IconButtonProps = ComponentProps<typeof IconButton>
type ContainerType = ComponentType<{ children?: ReactNode }>

type YouBarButtonElement = ReactElement<
	{ children?: ReactElement<IconButtonProps> },
	ContainerType
>

type MemoNotifications = {
	type: (props?: YouBarNotifProps) => ReactNode
}

type WithMemoName = FilterGenerator<
	<P = object>(
		name: string,
	) => Filter<{
		Result: MemoExoticComponent<FC<P>>
		Scopes: [typeof FilterScopes.Initialized]
	}>
>

const withMemoName = createFilterGenerator(
	([name], _, exports) =>
		exports !== null &&
		typeof exports === 'object' &&
		typeof exports.type === 'function' &&
		(exports.type.name === name || exports.type.displayName === name),
	([name]) => `youbarVoice.memo(${name})`,
	FilterScopes.Initialized,
) as WithMemoName

let cachedContainer: ContainerType | undefined

function getFallbackContainer(): ContainerType {
	if (!cachedContainer) {
		const [mod] = lookupModule(
			withProps<{ YouBarButtonContainer?: ContainerType }>(
				'YouBarButtonContainer',
			),
		)
		if (mod?.YouBarButtonContainer) {
			cachedContainer = mod.YouBarButtonContainer
		}
	}
	return cachedContainer ?? Fragment
}

// Unwrap fragments if another You Bar plugin ran first.
function extractButtonShell(node: ReactNode): {
	Container: ContainerType
	buttonProps: Partial<IconButtonProps>
} {
	if (isValidElement<{ children?: ReactNode }>(node)) {
		if (node.type === Fragment) {
			const list = Array.isArray(node.props?.children)
				? node.props.children
				: [node.props?.children]
			for (let i = list.length - 1; i >= 0; i--) {
				const found = extractButtonShell(list[i])
				if (found.Container !== Fragment) return found
			}
		} else {
			const child = node.props?.children
			const buttonProps = isValidElement<IconButtonProps>(child)
				? child.props
				: {}
			return {
				Container: node.type as ContainerType,
				buttonProps,
			}
		}
	}

	return {
		Container: getFallbackContainer(),
		buttonProps: {},
	}
}

export function patchYouBar(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
	storage: JsonStorage<Settings>,
): void {
	let patchedNotif = false

	const patchTarget = (target: MemoNotifications | undefined) => {
		if (patchedNotif || typeof target?.type !== 'function') return
		patchedNotif = true

		cleanup(
			instead(target, 'type', function (args, orig) {
				const voice = useVoiceState()
				const settings = normalizeSettings(
					storage.use() as Partial<Settings> | undefined,
				)

				const res = Reflect.apply(orig, this, args) as
					| YouBarButtonElement
					| null
					| undefined
				if (res == null || !voice.channelId) return res

				const { Container, buttonProps } = extractButtonShell(res)
				const hasNameplate = Boolean(args[0]?.hasNameplate)
				const baseVariant: IconButtonProps['variant'] =
					buttonProps.variant ??
					(hasNameplate ? 'secondary-overlay' : 'tertiary')
				const size: IconButtonProps['size'] = buttonProps.size ?? 'sm'

				const micIcon = voice.muted
					? getAssetIdByName('MicrophoneSlashIcon')
					: getAssetIdByName('MicrophoneIcon')
				const deafIcon = voice.deafened
					? getAssetIdByName('HeadphonesSlashIcon')
					: getAssetIdByName('HeadphonesIcon')
				const soundboardIcon = getAssetIdByName('SoundboardIcon')
				const hangUpIcon = getAssetIdByName('PhoneHangUpIcon')

				const channelId = voice.channelId
				const guildId = voice.guildId

				return (
					<>
						{settings.showMute && micIcon != null && (
							<Container key="youbar-voice-mute">
								<IconButton
									size={size}
									variant={voice.muted ? 'destructive' : baseVariant}
									icon={micIcon}
									accessibilityLabel={voice.muted ? 'Unmute' : 'Mute'}
									onPress={() => toggleSelfMute()}
								/>
							</Container>
						)}
						{settings.showDeafen && deafIcon != null && (
							<Container key="youbar-voice-deafen">
								<IconButton
									size={size}
									variant={voice.deafened ? 'destructive' : baseVariant}
									icon={deafIcon}
									accessibilityLabel={voice.deafened ? 'Undeafen' : 'Deafen'}
									onPress={() => toggleSelfDeaf()}
								/>
							</Container>
						)}
						{settings.showSoundboard && soundboardIcon != null && (
							<Container key="youbar-voice-soundboard">
								<IconButton
									size={size}
									variant={baseVariant}
									icon={soundboardIcon}
									accessibilityLabel="Soundboard"
									onPress={() => openSoundboardSheet(channelId, guildId)}
								/>
							</Container>
						)}
						{settings.showDisconnect && hangUpIcon != null && (
							<Container key="youbar-voice-disconnect">
								<IconButton
									size={size}
									variant="destructive"
									icon={hangUpIcon}
									accessibilityLabel="Disconnect"
									onPress={() => disconnectVoice()}
								/>
							</Container>
						)}
						{!settings.hideNotificationsInCall && res}
					</>
				)
			}),
		)
	}

	cleanup(
		getModuleWithImportedPath<{ default: MemoNotifications }>(
			'modules/main_tabs_v2/native/you_bar/YouBarNotificationsButton.tsx',
			mod => patchTarget(mod?.default),
		),
		getModules(
			withMemoName<YouBarNotifProps>('YouBarNotificationsButton'),
			mod => patchTarget(mod as unknown as MemoNotifications),
		),
	)
}
