import express from 'express'
import { getEarlySuccess, markEarlySuccessNotificationRead, reviewEarlySuccessNotification } from '../controllers/earlySuccessController.js'
import { authenticateToken, requireRole } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

const router = express.Router()

router.use(authenticateToken, requireRole('Admin', 'Student', 'Mentor', 'Faculty'))
router.get('/', asyncHandler(getEarlySuccess))
router.patch('/notifications/:notificationId/read', asyncHandler(markEarlySuccessNotificationRead))
router.patch('/notifications/:notificationId/review', requireRole('Admin', 'Mentor', 'Faculty'), asyncHandler(reviewEarlySuccessNotification))

export default router
