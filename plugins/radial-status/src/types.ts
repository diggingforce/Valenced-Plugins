export type ColorPreset = 'discord' | 'vibrant' | 'pastel'

export interface Settings {
	ringThickness: number
	ringGap: number
	showOffline: boolean
	showMobileIcon: boolean
	colorPreset: ColorPreset
}

export const THICKNESS_STEPS = [1.5, 2, 2.5, 3] as const
export const GAP_STEPS = [0, 1, 2, 3] as const

export const DefaultSettings: Settings = {
	ringThickness: 2,
	ringGap: 2,
	showOffline: true,
	showMobileIcon: true,
	colorPreset: 'discord',
}

function snapStep(
	value: number | undefined,
	steps: readonly number[],
	fallback: number,
): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
	let best = steps[0]
	for (const step of steps) {
		if (Math.abs(step - value) < Math.abs(best - value)) {
			best = step
		}
	}
	return best
}

export function normalizeSettings(
	raw: Partial<Settings> | undefined,
): Settings {
	const preset: ColorPreset =
		raw?.colorPreset === 'vibrant' || raw?.colorPreset === 'pastel'
			? raw.colorPreset
			: 'discord'

	return {
		ringThickness: snapStep(
			raw?.ringThickness,
			THICKNESS_STEPS,
			DefaultSettings.ringThickness,
		),
		ringGap: snapStep(raw?.ringGap, GAP_STEPS, DefaultSettings.ringGap),
		showOffline: raw?.showOffline ?? DefaultSettings.showOffline,
		showMobileIcon: raw?.showMobileIcon ?? DefaultSettings.showMobileIcon,
		colorPreset: preset,
	}
}
