// Percentages are a scoring convention. The user supplies their own maximum.
export const zoneLabels = ['Below 50%', '50–59%', '60–69%', '70–79%', '80%+']
export const defaultRates = [1, 2, 3, 4]
export const validBpm = n => Number.isInteger(n) && n > 0 && n <= 300

export function zoneIndex(bpm, maxBpm) {
  if (!validBpm(bpm) || !validBpm(maxBpm)) throw new Error('Enter a valid heart rate in whole beats per minute.')
  return Math.max(0, Math.min(4, Math.floor(bpm * 10 / maxBpm) - 4))
}

export function validRates(rates) {
  return Array.isArray(rates) && rates.length === 4 && rates.some(n => n > 0)
    && Array.from(rates).every(n => Number.isInteger(n) && n >= 0 && n <= 99)
}

export function heartPoints(seconds, rates = defaultRates) {
  if (!validRates(rates) || !Array.isArray(seconds) || seconds.length !== 5) return 0
  return rates.reduce((sum, rate, i) => sum + rate * seconds[i + 1], 0) / 60
}

export function checkedZones(value, duration) {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 3 ||
      !validBpm(value.maxBpm) || !['manual', 'bluetooth', 'apple', 'file'].includes(value.source) ||
      !Array.isArray(value.seconds) || value.seconds.length !== 5 ||
      !Array.from(value.seconds).every(n => Number.isInteger(n) && n >= 0 && n <= 86400)) {
    throw new Error('Check the maximum heart rate and all five zone times.')
  }
  const total = value.seconds.reduce((a,b)=>a+b,0)
  if (total < 1 || total > 86400) throw new Error('Enter between one second and 24 hours of zone time.')
  if (total > duration) throw new Error('Heart rate zone time exceeds the activity duration. Update Duration or edit the zones.')
  return {maxBpm:value.maxBpm, seconds:[...value.seconds], source:value.source}
}
