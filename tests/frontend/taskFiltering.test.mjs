import assert from 'node:assert/strict'
import test from 'node:test'
import { filterTasks } from '../../src/modules/tasks/utils/filterTasks.ts'

const today = '2026-12-08'
const tasks = [
  {
    id: 'due-today',
    semester: '1.º Semestre',
    courseId: null,
    tags: [],
    completed: false,
    dueDate: today,
  },
  {
    id: 'overdue',
    semester: '1.º Semestre',
    courseId: 'math',
    tags: [],
    completed: false,
    dueDate: '2026-12-07',
  },
  {
    id: 'future',
    semester: '1.º Semestre',
    courseId: null,
    tags: [],
    completed: false,
    dueDate: '2026-12-10',
  },
  {
    id: 'completed',
    semester: '1.º Semestre',
    courseId: null,
    tags: [],
    completed: true,
    dueDate: today,
  },
  {
    id: 'other-semester',
    semester: '2.º Semestre',
    courseId: null,
    tags: [],
    completed: false,
    dueDate: today,
  },
]

function applyFilter(filter, courseId = 'all') {
  return filterTasks(tasks, {
    semester: '1.º Semestre',
    courseId,
    courses: [{ id: 'math', name: 'Matemática' }],
    filter,
    today,
  }).map((task) => task.id)
}

test('shows only incomplete due and overdue tasks in the today filter', () => {
  assert.deepEqual(applyFilter('Para hoje'), ['overdue', 'due-today'])
})

test('filters pending and completed tasks within the selected semester', () => {
  assert.deepEqual(applyFilter('Pendentes'), ['overdue', 'due-today', 'future'])
  assert.deepEqual(applyFilter('Concluídas'), ['completed'])
})

test('matches a selected course by id or legacy course tag', () => {
  const taggedTask = {
    ...tasks[0],
    id: 'legacy-tag',
    courseId: null,
    tags: ['Matemática'],
  }

  assert.deepEqual(
    filterTasks([...tasks, taggedTask], {
      semester: '1.º Semestre',
      courseId: 'math',
      courses: [{ id: 'math', name: 'Matemática' }],
      filter: 'Todas',
      today,
    }).map((task) => task.id),
    ['overdue', 'legacy-tag'],
  )
})
