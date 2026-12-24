import { expect, it } from 'vitest'
import { decimal, euroMillions, percent, searchKey, signed } from './format'
import { sortRows } from './useSort'

it('sıralama: boş yaş iki yönde de sonda, Türkçe harfler doğru yerde', () => {
  const ages = [30, null, 20].map((age) => ({ age }))
  expect(sortRows(ages, (r) => r.age, true).map((r) => r.age)).toEqual([30, 20, null])
  expect(sortRows(ages, (r) => r.age, false).map((r) => r.age)).toEqual([20, 30, null])
  expect(sortRows(['Zonguldak', 'Çorum', 'Göztepe', 'Ceyhan'], (s) => s, false))
    .toEqual(['Ceyhan', 'Çorum', 'Göztepe', 'Zonguldak'])
})

it('biçimlendirme', () => {
  expect(euroMillions(149_900_000)).toBe('€149,9M')
  expect(euroMillions(330_000)).toBe('€0,33M')
  expect(percent(0.0004)).toBe('<%0,1')
  expect(signed(-22.6)).toBe('−22,6')
  expect(signed(0.01)).toBeNull()
  expect(decimal(-0.04)).toBe('0,0')
  expect(searchKey('İlkay Gündoğan')).toBe('ilkay gundogan')
})
