import express from 'express'
import {
  createRiskIntervention,
  getRiskIntelligence,
  recordRiskAssessment,
  updateRiskIntervention
} from '../controllers/riskIntelligenceController.js'
import { authenticateToken, requireRole } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

const router = express.Router()

router.get('/', authenticateToken, requireRole('Admin', 'Mentor', 'Faculty'), asyncHandler(getRiskIntelligence))
router.post('/assessments/:studentId', authenticateToken, requireRole('Admin', 'Mentor', 'Faculty'), asyncHandler(recordRiskAssessment))
router.post('/:studentId/interventions', authenticateToken, requireRole('Admin', 'Mentor', 'Faculty'), asyncHandler(createRiskIntervention))
router.patch('/interventions/:id', authenticateToken, requireRole('Admin', 'Mentor', 'Faculty'), asyncHandler(updateRiskIntervention))

export default router
