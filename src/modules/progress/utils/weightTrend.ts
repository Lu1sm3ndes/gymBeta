export interface WeightEntry {
  date: string
  weight: number
}

export interface WeightTrend {
  currentAverage: number | null
  currentDays: number
  previousAverage: number | null
  previousDays: number
  weeklyChange: number | null
}

function localDate(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

export function calculateWeightTrend(
  weighIns: readonly WeightEntry[],
  today: Date = new Date(),
): WeightTrend {
  function averageBetween(startOffset: number): { average: number | null; days: number } {
    const readingsByDate = new Map<string, number[]>()
    for (let offset = startOffset; offset < startOffset + 7; offset += 1) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset)
      readingsByDate.set(localDate(date), [])
    }

    for (const weighIn of weighIns) {
      const readings = readingsByDate.get(weighIn.date)
      if (readings) readings.push(weighIn.weight)
    }

    const readingsByDay = [...readingsByDate.values()]
    const readings = readingsByDay.flat()
    return {
      average: readings.length
        ? readings.reduce((sum, weight) => sum + weight, 0) / readings.length
        : null,
      days: readingsByDay.filter((dayReadings) => dayReadings.length > 0).length,
    }
  }

  const current = averageBetween(0)
  const previous = averageBetween(7)
  return {
    currentAverage: current.average,
    currentDays: current.days,
    previousAverage: previous.average,
    previousDays: previous.days,
    weeklyChange:
      current.average !== null && previous.average !== null
        ? current.average - previous.average
        : null,
  }
}
