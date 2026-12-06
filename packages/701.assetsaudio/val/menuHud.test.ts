import { describe, expect, it } from 'vitest'
import { formatHudLines } from '../98.menu.unit/buz/00.menu.buzz.js'

describe('Audio upper-left HUD formatting', () => {
    it('formats empty vault status with 0.00 GB used and 4.00 GB left', () => {
        expect(formatHudLines({ bytes: 0, pct: '0.00' })).toEqual([
            'O AUDIO STATUS',
            '  Used: 0.00 GB (0.00% of 4 GB)',
            '  Left: 4.00 GB (100.00% free)',
        ])
    })

    it('formats partial usage matching the 993.gears layout', () => {
        const bytes = Math.round(2.37 * 1024 ** 3)
        expect(formatHudLines({ bytes, pct: '59.20' })).toEqual([
            'O AUDIO STATUS',
            '  Used: 2.37 GB (59.20% of 4 GB)',
            '  Left: 1.63 GB (40.80% free)',
        ])
    })

    it('clamps negative left values when quota is exceeded', () => {
        const bytes = 5 * 1024 ** 3
        expect(formatHudLines({ bytes, pct: '125.00' })).toEqual([
            'O AUDIO STATUS',
            '  Used: 5.00 GB (100.00% of 4 GB)',
            '  Left: 0.00 GB (0.00% free)',
        ])
    })
})
