export type TaskFilter = 'Todas' | 'Pendentes' | 'Para hoje' | 'Concluídas'

interface FilterableTask {
  semester: string
  courseId: string | null
  tags: readonly string[]
  completed: boolean
  dueDate: string | null
}

interface CourseFilter {
  id: string
  name: string
}

interface FilterTasksOptions {
  semester: string
  courseId: string
  courses: readonly CourseFilter[]
  filter: TaskFilter
  today: string
}

export function filterTasks<T extends FilterableTask>(
  tasks: readonly T[],
  options: FilterTasksOptions,
): T[] {
  const course = options.courses.find((item) => item.id === options.courseId)

  return tasks
    .filter((task) => task.semester === options.semester)
    .filter(
      (task) =>
        options.courseId === 'all' ||
        task.courseId === options.courseId ||
        Boolean(course && task.tags.includes(course.name)),
    )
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
