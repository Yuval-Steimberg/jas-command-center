/**
 * Label formats. One place for the label printer's size, so the page, the
 * print rule and the guide agree. 62 mm is the width of Brother's DK
 * continuous rolls (QL-800 / QL-820NWB); the printer cuts each label at 40 mm.
 */
export const LABEL_ROLL = { widthMm: 62, heightMm: 40 } as const

export type LabelFormat = 'sheet' | 'roll'

/** `?format=` from a URL: the label printer by default, an A4 sheet only when asked. */
export const labelFormat = (raw: string | string[] | undefined): LabelFormat => (raw === 'sheet' ? 'sheet' : 'roll')
