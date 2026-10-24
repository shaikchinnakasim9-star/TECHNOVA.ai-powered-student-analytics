import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import test from 'node:test'
import { changePassword, login } from '../controllers/authController.js'
import { resetStudentPasswords } from '../controllers/roleManagementController.js'
import { authenticateToken } from '../middleware/auth.js'
import { users } from '../services/demoDataService.js'

function responseRecorder() {
  return {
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
}

test('admin student password reset issues unique one-time passwords and requires replacement', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  const previousJwtSecret = process.env.JWT_SECRET
  const previousUsers = users.map((user) => ({ ...user }))
  delete process.env.MONGODB_URI
  process.env.JWT_SECRET = 'password-reset-test-secret'
  users.push(
    { id: 'reset-student-a', name: 'Reset Student A', email: 'reset-a@example.edu', role: 'Student', studentId: 'RESET-A', password: 'old-password-a', status: 'Active' },
    { id: 'reset-student-b', name: 'Reset Student B', email: 'reset-b@example.edu', role: 'Student', studentId: 'RESET-B', password: 'old-password-b', status: 'Active' }
  )

  try {
    const resetResponse = responseRecorder()
    await resetStudentPasswords({ user: { role: 'Admin' } }, resetResponse)

    assert.equal(resetResponse.body.count, 3)
    assert.equal(new Set(resetResponse.body.credentials.map(({ temporaryPassword }) => temporaryPassword)).size, 3)
    for (const credential of resetResponse.body.credentials) {
      const user = users.find((entry) => entry.email === credential.email)
      assert.equal(user.mustChangePassword, true)
      assert.ok(await bcrypt.compare(credential.temporaryPassword, user.password))
    }

    const credential = resetResponse.body.credentials.find(({ email }) => email === 'reset-a@example.edu')
    const loginResponse = responseRecorder()
    await login({ body: { email: credential.email, password: credential.temporaryPassword, role: 'Student' } }, loginResponse)
    assert.equal(loginResponse.body.mustChangePassword, true)

    const token = loginResponse.body.token
    let protectedRoutePassed = false
    const protectedResponse = responseRecorder()
    await authenticateToken({
      headers: { authorization: `Bearer ${token}` },
      baseUrl: '/api/students',
      path: '/'
    }, protectedResponse, () => { protectedRoutePassed = true })
    assert.equal(protectedRoutePassed, false)
    assert.equal(protectedResponse.statusCode, 403)

    const changeResponse = responseRecorder()
    await changePassword({
      user: jwt.verify(token, process.env.JWT_SECRET),
      body: { currentPassword: credential.temporaryPassword, newPassword: 'a-unique-student-password-2026' }
    }, changeResponse)
    assert.equal(changeResponse.statusCode, 200)
    assert.equal(users.find((entry) => entry.email === credential.email).mustChangePassword, false)

    const staleTokenResponse = responseRecorder()
    await authenticateToken({
      headers: { authorization: `Bearer ${token}` },
      baseUrl: '/api/students',
      path: '/'
    }, staleTokenResponse, () => { protectedRoutePassed = true })
    assert.equal(staleTokenResponse.statusCode, 403)

    const nextLogin = responseRecorder()
    await login({ body: { email: credential.email, password: 'a-unique-student-password-2026', role: 'Student' } }, nextLogin)
    assert.equal(nextLogin.body.mustChangePassword, false)
  } finally {
    users.splice(0, users.length, ...previousUsers)
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = previousJwtSecret
  }
})
