const NASA_BASE_URL =
	'https://assets.science.nasa.gov/dynamicimage/assets/science/missions/landsat/your-name-in-landsat-images/'

export const LETTER_FILES: Record<string, readonly string[]> = {
	A: [
		'a-0-hickman-Kentucky.png',
		'a-1-FarmIsland-Maine.png',
		'a-2-guakhmaz-azerbaijan.png',
		'a-3-YukonDelta-Alaska.png',
		'a-4-Lake-Mjøsa-Norway.png',
	],
	B: ['b-0-HollaBend-Arkansas.png', 'b-1-Humaitá-Brazil.png'],
	C: [
		'c-0-BlackRockDesert-Nevada.png',
		'c-1-DeceptionIsland-Antarctica.png',
		'c-2-FalseRiver-Louisiana.png',
	],
	D: ['d-0-AkimiskiIsland-Canada.png', 'd-1-LakeTandou-Australia.png'],
	E: [
		'e-0-FirnfilledFjords-Tibet.png',
		'e-1-SeaofOkhotsk.png',
		'e-2-BellonaPlateau.png',
		'e-3-breiðamerkurjökull-iceland.png',
	],
	F: ['f-0-MatoGrosso-Brazil.png', 'f-1-KrugerNationalPark-SouthAfrica.png'],
	G: ['g-0-FonteBoa-Amazonas.png'],
	H: ['h-0-southwestern-kyrgystan.png', 'h-1-khorinsky-district-russia.png'],
	I: [
		'i-0-Borgarbyggð-Iceland.png',
		'i-1-Canandaigua-Lake-NewYork.png',
		'i-2-EtoshaNationalPark-Namibia.png',
		'i-3-djebelOuarkziz-morocco.png',
		'i-4-HoluhraunIceField-iceland.png',
	],
	J: [
		'j-0-GreatBarrierReef.png',
		'j-1-KarakayaDam-Turkey.png',
		'j-2-LakeSuperior-NorthAmerica.png',
	],
	K: ['k-0-SirmilikNationalPark-Canada.png', 'k-1-Golmund-China.png'],
	L: [
		'l-0-Nusantara-Indonesia.png',
		'l-1-Xinjiang-China.png',
		'l-2-ReginaSaskatchewan-Canada.png',
		'l-3-ReginaSaskatchewan-Canada.png',
	],
	M: [
		'm-0-ShenandoahRiver-Virginia.png',
		'm-1-PotomacRiver.png',
		'm-2-TianShanMountains-Kyrgyzstan.png',
	],
	N: [
		'n-0-YapacaniBolivia.png',
		'n-1-YapacaniBolivia.png',
		'n-2-SãoMigueldoAraguaia-Brazil.png',
	],
	O: ['o-0-CraterLake-Oregon.png', 'o-1-ManicouaganReservoir.png'],
	P: ['p-0-MackenzieRiverDelta-Canada.png', 'p-1-RiberaltaBolivia.png'],
	Q: ['q-0-LonarCrater-India.png', 'q-1-MountTambora-Indonesia.png'],
	R: [
		'r-0-LagoMenendez-Argentina.png',
		'r-1-ProvinceofSondrio-Italy.png',
		'r-2-florida-keys.png',
		'r-3-canyonlandsNationalPark-utah.png',
	],
	S: [
		's-0-MackenzieRiver.png',
		's-1-nDjamena-chad.png',
		's-2-RioChapare-Bolivia.png',
	],
	T: ['t-0-Liwa-United Arab Emirates.png', 't-1-LenaRiverDelta.png'],
	U: [
		'u-0-CanyonlandsNationalPark-Utah.png',
		'u-1-BamforthNationalWildlifeRefuge-Wyoming.png',
	],
	V: [
		'v-0-CellinaandMedunaRivers-Italy.png',
		'v-1-NewSouthWales-Australia.png',
		'v-2-PadmaRiver-Bangladesh.png',
		'v-3-Mapleton-Maine.png',
	],
	W: ['w-0-PonoyRiver-Russia.png', 'w-1-LaPrimavera-Columbia.png'],
	X: [
		'x-0-WolstenholmeFjord-Greenland.png',
		'x-1-DavisStrait-Greenland.png',
		'x-2-SermersooqMunicipality-Greenland.png',
	],
	Y: [
		'y-0-BíobíoRiver-Chile.png',
		'y-1-EstuariodeVirrila-Peru.png',
		'y-2-tasmanGlacier-newZealand.png',
	],
	Z: ['z-0-PrimaveradoLeste-Brazil.png', 'z-1-MohammedBoudiaf-Algeria.png'],
}

function hashSeed(str: string): number {
	let h = 0
	for (let i = 0; i < str.length; i++) {
		h = (Math.imul(31, h) + str.charCodeAt(i)) | 0
	}
	return Math.abs(h)
}

export function pickLetterUrl(
	letter: string,
	seed: string,
	randomize: boolean,
): string | null {
	const variants = LETTER_FILES[letter]
	if (!variants || variants.length === 0) return null
	const index = randomize
		? Math.floor(Math.random() * variants.length)
		: hashSeed(seed) % variants.length
	const file = variants[index]
	return `${NASA_BASE_URL}${encodeURIComponent(file)}?w=100`
}
