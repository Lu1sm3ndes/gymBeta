export type TaskFilter = 'Todas' | 'Pendentes' | 'Para hoje' | 'Concluídas'
export type TaskArea = 'Uni' | 'Geral'

interface FilterableTask {
  completed: boolean
  dueDate: string | null
}

interface AreaTask {
  category: TaskArea
}

interface FilterTasksOptions {
  filter: TaskFilter
  today: string
}

export function filterTasksByArea<T extends AreaTask>(
  tasks: readonly T[],
  area: TaskArea,
): T[] {
  return tasks.filter((task) => task.category === area)
}

export function filterTasks<T extends FilterableTask>(
  tasks: readonly T[],
  options: FilterTasksOptions,
): T[] {
  return tasks
    .filter((task) => {
      if (options.filter === 'Pendentes') return !task.completed
      if (options.filter === 'Concluídas') return task.completed
      if (options.filter === 'Para hoje')
        return !task.completed && task.dueDate !== null && task.dueDate <= options.today
      return true
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed)
      return (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31')
    })
}
