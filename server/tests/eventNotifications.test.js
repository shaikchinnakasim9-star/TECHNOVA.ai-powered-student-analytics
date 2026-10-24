import assert from 'node:assert/strict'
import test from 'node:test'
import { createEvent } from '../controllers/roleManagementController.js'
import { dbState, users } from '../services/demoDataService.js'

test('publishing an event notifies active students and mentors but not admins', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  const previousEvents = [...dbState.events]
  const previousNotifications = [...dbState.notifications]
  const previousUsers = [...users]
  process.env.MONGODB_URI = '<test-placeholder>'
  users.push({ id: 'mentor-test', role: 'Mentor', status: 'Active' })

  try {
    const response = {
      statusCode: 200,
      status(code) {
        this.statusCode = code
        return this
      },
      json(body) {
        this.body = body
        return this
      }
    }

    await createEvent({
      user: { id: 'admin-test' },
      body: {
        title: 'Campus Innovation Day',
        description: 'Student project showcase',
        date: '2026-11-01',
        time: '10:00',
        location: 'Main Hall',
        published: true
      }
    }, response)

    assert.equal(response.statusCode, 201)
    assert.equal(response.body.title, 'Campus Innovation Day')
    const generatedNotifications = dbState.notifications.filter((notification) =>
      notification.title === 'New campus event: Campus Innovation Day')
    const recipientRoles = generatedNotifications.map((notification) =>
      users.find((user) => user.id === notification.recipientId)?.role)

    assert.deepEqual(recipientRoles.sort(), ['Faculty', 'Mentor', 'Student'])
    assert.ok(generatedNotifications.every((notification) => notification.type === 'event'))
  } finally {
    dbState.events.splice(0, dbState.events.length, ...previousEvents)
    dbState.notifications.splice(0, dbState.notifications.length, ...previousNotifications)
    users.splice(0, users.length, ...previousUsers)
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})
