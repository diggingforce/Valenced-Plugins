import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { runLandsatCommand } from './upload'
import type { PluginApi } from '@valenced/plugins/types'

interface CommandOption {
	name: string
	displayName: string
	description: string
	displayDescription: string
	type: number
	required?: boolean
}

interface BuiltInCommand {
	id: string
	name: string
	displayName: string
	untranslatedName: string
	description: string
	displayDescription: string
	untranslatedDescription: string
	applicationId: string
	type: number
	inputType: number
	options?: CommandOption[]
	execute: (
		args: Array<{ name: string; value: unknown }>,
		ctx: { channel?: { id?: string } },
	) => void
}

interface CommandsModule {
	getBuiltInCommands: (
		type: number | number[],
		includeBuiltIn?: boolean,
		includeHidden?: boolean,
	) => BuiltInCommand[]
}

const COMMAND_TYPE_CHAT = 1
const INPUT_TYPE_BUILT_IN = 1
const OPTION_TYPE_STRING = 3
const OPTION_TYPE_BOOLEAN = 5

function computeNextCommandId(existing: BuiltInCommand[]): number {
	let minId = -1200
	for (const cmd of existing) {
		const parsed = Number.parseInt(cmd.id, 10)
		if (Number.isFinite(parsed) && parsed < minId) {
			minId = parsed
		}
	}
	return minId - 1
}

export function registerLandsatCommand(cleanup: PluginApi['cleanup']): void {
	cleanup(
		getModules(withProps<CommandsModule>('getBuiltInCommands'), commandsMod => {
			let existing: BuiltInCommand[] = []
			try {
				existing = commandsMod.getBuiltInCommands(
					COMMAND_TYPE_CHAT,
					true,
					false,
				)
			} catch {
				try {
					existing = commandsMod.getBuiltInCommands(
						[COMMAND_TYPE_CHAT],
						true,
						false,
					)
				} catch {}
			}

			const cmdId = computeNextCommandId(existing)

			const landsatCmd: BuiltInCommand = {
				id: String(cmdId),
				name: 'landsat',
				displayName: 'landsat',
				untranslatedName: 'landsat',
				description: 'Spell text using NASA Landsat satellite images.',
				displayDescription: 'Spell text using NASA Landsat satellite images.',
				untranslatedDescription:
					'Spell text using NASA Landsat satellite images.',
				applicationId: '-1',
				type: COMMAND_TYPE_CHAT,
				inputType: INPUT_TYPE_BUILT_IN,
				options: [
					{
						name: 'text',
						displayName: 'text',
						description: 'Word or name to spell (letters A-Z)',
						displayDescription: 'Word or name to spell (letters A-Z)',
						type: OPTION_TYPE_STRING,
						required: true,
					},
					{
						name: 'random',
						displayName: 'random',
						description: 'Use random satellite letter images',
						displayDescription: 'Use random satellite letter images',
						type: OPTION_TYPE_BOOLEAN,
						required: false,
					},
				],
				execute(args, ctx) {
					const textOpt = args?.find(a => a.name === 'text') ?? args?.[0]
					const randOpt = args?.find(a => a.name === 'random')
					const rawText = String(textOpt?.value ?? '')
					const randVal = randOpt?.value === true
					void runLandsatCommand(ctx?.channel?.id, rawText, randVal)
				},
			}

			cleanup(
				instead(commandsMod, 'getBuiltInCommands', function (args, orig) {
					const res = Reflect.apply(orig, this, args)
					if (!Array.isArray(res)) return res

					const typeArg = args[0]
					const matchesChat =
						typeArg === COMMAND_TYPE_CHAT ||
						(Array.isArray(typeArg) && typeArg.includes(COMMAND_TYPE_CHAT))
					if (!matchesChat) return res

					const hasCmd = res.some(c => c?.name === 'landsat')
					return hasCmd ? res : [...res, landsatCmd]
				}),
			)
		}),
	)
}
