import express from 'express'
import { changePassword, login } from '../controllers/authController.js'
import { authenticateToken } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

const router = express.Router()

router.post('/login', asyncHandler(login))
router.post('/change-password', authenticateToken, asyncHandler(changePassword))

export default router
