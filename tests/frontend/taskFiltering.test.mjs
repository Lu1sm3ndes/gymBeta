import assert from 'node:assert/strict'
import test from 'node:test'
import { filterTasks, filterTasksByArea } from '../../src/modules/tasks/utils/filterTasks.ts'

const today = '2026-12-08'
const tasks = [
  {
    id: 'due-today',
    completed: false,
    dueDate: today,
  },
  {
    id: 'overdue',
    completed: false,
    dueDate: '2026-12-07',
  },
  {
    id: 'future',
    completed: false,
    dueDate: '2026-12-10',
  },
  {
    id: 'completed',
    completed: true,
    dueDate: today,
  },
  {
    id: 'other-semester',
    completed: false,
    dueDate: today,
  },
]

function applyFilter(filter) {
  return filterTasks(tasks, {
    filter,
    today,
  }).map((task) => task.id)
}

test('shows only incomplete due and overdue tasks in the today filter', () => {
  assert.deepEqual(applyFilter('Para hoje'), ['overdue', 'due-today', 'other-semester'])
})

test('shows tasks across previous semester boundaries', () => {
  assert.deepEqual(applyFilter('Pendentes'), ['overdue', 'due-today', 'other-semester', 'future'])
  assert.deepEqual(applyFilter('Concluídas'), ['completed'])
})

test('keeps university and general tasks in their selected areas', () => {
  const areaTasks = [
    { id: 'personal', category: 'Geral' },
    { id: 'coursework', category: 'Uni' },
  ]

  assert.deepEqual(filterTasksByArea(areaTasks, 'Geral').map((task) => task.id), ['personal'])
  assert.deepEqual(filterTasksByArea(areaTasks, 'Uni').map((task) => task.id), ['coursework'])
})
