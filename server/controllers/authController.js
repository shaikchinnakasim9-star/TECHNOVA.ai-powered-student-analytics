import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import { users } from '../services/demoDataService.js'
import { User } from '../models/index.js'
import { isDatabaseConfigured } from '../services/databaseService.js'

function getJwtSecret() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET must be configured before authentication is used.')
  return process.env.JWT_SECRET
}

export async function login(req, res) {
  const { email, password, role } = req.body || {}
  const normalizedEmail = String(email || '').trim().toLowerCase()

  const user = isDatabaseConfigured()
    ? await User.findOne({ email: normalizedEmail }).lean()
    : users.find((entry) => entry.email.toLowerCase() === normalizedEmail)
  const storedPassword = user?.password || ''
  const isHashedPassword = /^\$2[aby]\$/.test(storedPassword)
  const passwordMatches = isHashedPassword
    ? await bcrypt.compare(String(password || ''), storedPassword)
    : storedPassword === password
  if (!user || !passwordMatches) {
    return res.status(401).json({ message: 'Invalid email or password' })
  }

  if (user.status === 'Inactive') {
    return res.status(403).json({ message: 'This account is inactive. Contact an administrator.' })
  }

  const effectiveRole = user.role === 'Faculty' ? 'Mentor' : user.role
  const requestedRole = String(role || '').toLowerCase()
  if (requestedRole && ![effectiveRole.toLowerCase(), user.role.toLowerCase()].includes(requestedRole)) {
    return res.status(403).json({ message: 'Selected role does not match the account.' })
  }

  if (!isHashedPassword) {
    const hashedPassword = await bcrypt.hash(String(password), 12)
    if (isDatabaseConfigured()) {
      await User.updateOne({ _id: user._id }, { $set: { password: hashedPassword } })
    } else {
      user.password = hashedPassword
    }
  }

  const token = jwt.sign({
    id: user.id || user._id.toString(),
    email: user.email,
    role: effectiveRole,
    studentId: user.studentId || null,
    mustChangePassword: Boolean(user.mustChangePassword),
    passwordVersion: user.passwordVersion || 0
  }, getJwtSecret(), {
    expiresIn: '8h'
  })

  return res.json({
    token,
    user: {
      id: user.id || user._id.toString(),
      name: user.name,
      email: user.email,
      role: effectiveRole,
      studentId: user.studentId || null
    },
    mustChangePassword: Boolean(user.mustChangePassword)
  })
}

export async function changePassword(req, res) {
  if (req.user.role !== 'Student' || req.user.mustChangePassword !== true) {
    return res.status(403).json({ message: 'A temporary student password is required to use this action.' })
  }

  const currentPassword = String(req.body?.currentPassword || '')
  const newPassword = String(req.body?.newPassword || '')
  if (newPassword.length < 12) {
    return res.status(400).json({ message: 'Your new password must contain at least 12 characters.' })
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({ message: 'Choose a new password different from your temporary password.' })
  }

  const user = isDatabaseConfigured()
    ? await User.findById(req.user.id).lean()
    : users.find((entry) => String(entry.id) === String(req.user.id))
  if (!user || user.role !== 'Student' || !user.mustChangePassword
    || (user.passwordVersion || 0) !== (req.user.passwordVersion || 0)) {
    return res.status(409).json({ message: 'This password reset is no longer valid. Sign in again with your current password.' })
  }

  const passwordMatches = /^\$2[aby]\$/.test(user.password || '')
    ? await bcrypt.compare(currentPassword, user.password)
    : user.password === currentPassword
  if (!passwordMatches) {
    return res.status(401).json({ message: 'Temporary password is incorrect.' })
  }

  const password = await bcrypt.hash(newPassword, 12)
  const passwordVersion = (user.passwordVersion || 0) + 1
  if (isDatabaseConfigured()) {
    const result = await User.updateOne(
      { _id: user._id, passwordVersion: user.passwordVersion || 0, mustChangePassword: true },
      { $set: { password, mustChangePassword: false, passwordVersion } }
    )
    if (result.modifiedCount !== 1) {
      return res.status(409).json({ message: 'This password reset is no longer valid. Sign in again with your current password.' })
    }
  } else {
    user.password = password
    user.mustChangePassword = false
    user.passwordVersion = passwordVersion
  }

  const effectiveRole = user.role === 'Faculty' ? 'Mentor' : user.role
  const token = jwt.sign({
    id: user.id || user._id.toString(),
    email: user.email,
    role: effectiveRole,
    studentId: user.studentId || null,
    mustChangePassword: false,
    passwordVersion
  }, getJwtSecret(), { expiresIn: '8h' })

  return res.json({
    token,
    user: {
      id: user.id || user._id.toString(),
      name: user.name,
      email: user.email,
      role: effectiveRole,
      studentId: user.studentId || null
    }
  })
}
