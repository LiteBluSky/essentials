import { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { format } from 'date-fns'

/** Android's date dialog; resolves with the day picked (local midnight), or
 * null when dismissed. */
export function pickDay(initial: Date = new Date()): Promise<Date | null> {
  return new Promise((resolve) => {
    DateTimePickerAndroid.open({
      value: initial,
      mode: 'date',
      firstDayOfWeek: 1,
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return resolve(null)
        resolve(new Date(date.getFullYear(), date.getMonth(), date.getDate()))
      },
    })
  })
}

/** Android's time dialog for `day`; resolves with that day at the time
 * picked, or null when dismissed. */
export function pickTime(day: Date): Promise<Date | null> {
  return new Promise((resolve) => {
    DateTimePickerAndroid.open({
      value: day,
      mode: 'time',
      is24Hour: true,
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return resolve(null)
        const next = new Date(day)
        next.setHours(date.getHours(), date.getMinutes(), 0, 0)
        resolve(next)
      },
    })
  })
}

/** Local `YYYY-MM-DD`. */
export function dayKey(date: Date) {
  return format(date, 'yyyy-MM-dd')
}

/** A local `YYYY-MM-DD` as a Date at local midnight. */
export function fromDayKey(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}
