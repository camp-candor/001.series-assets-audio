import { describe, expect, it } from 'vitest'
import { formatHudLines } from '../98.menu.unit/buz/00.menu.buzz.js'

describe('Audio HUD Status Display', () => {
    it('formats uninitialized zero-byte state', () => {
        expect(
            formatHudLines({
                health: 'UNINITIALIZED',
                bytes: 0,
                pct: '0.00',
            }),
        ).toEqual([
            'O AUDIO STATUS',
            '  Used: 0.00 GB (0.00% of 4 GB)',
            '  Left: 4.00 GB (100.00% free)',
        ])
    })

    it('formats partial vault usage and remaining capacity', () => {
        const bytes = Math.round(2.37 * 1024 ** 3)
        expect(
            formatHudLines({
                health: 'HEALTHY',
                bytes,
                pct: '59.20',
            }),
        ).toEqual([
            'O AUDIO STATUS',
            '  Used: 2.37 GB (59.20% of 4 GB)',
            '  Left: 1.63 GB (40.80% free)',
        ])
    })

    it('clamps over-ceiling usage and emits pure 7-bit ASCII', () => {
        const lines = formatHudLines({
            health: 'QUOTA_EXCEEDED',
            bytes: 4294967296,
            pct: '100.00',
        })
        expect(lines).toEqual([
            'O AUDIO STATUS',
            '  Used: 4.00 GB (100.00% of 4 GB)',
            '  Left: 0.00 GB (0.00% free)',
        ])
        for (const line of lines) {
            expect(/^[\x20-\x7e]+$/.test(line)).toBe(true)
        }
    })
})
