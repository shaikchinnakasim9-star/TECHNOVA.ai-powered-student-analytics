import test from 'node:test'
import assert from 'node:assert/strict'
import { isDatabaseConfigured } from '../services/databaseService.js'

test('treats an unfinished Atlas URI as demo mode', () => {
  const previousUri = process.env.MONGODB_URI
  process.env.MONGODB_URI = 'mongodb+srv://user:<db_password>@cluster.example.mongodb.net/'

  try {
    assert.equal(isDatabaseConfigured(), false)
  } finally {
    if (previousUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousUri
  }
})

test('recognizes a complete MongoDB URI as database mode', () => {
  const previousUri = process.env.MONGODB_URI
  process.env.MONGODB_URI = 'mongodb+srv://user:password@cluster.example.mongodb.net/'

  try {
    assert.equal(isDatabaseConfigured(), true)
  } finally {
    if (previousUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousUri
  }
})
