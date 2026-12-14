import doctorFullBodyAnatomy from './doctor-full-body-anatomy.png'
import doctorSpineVisual from './doctor-spine-visual.png'
import doctorKneeJoint from './doctor-knee-joint.png'
import doctorHipJoint from './doctor-hip-joint.png'
import patientRehabilitation from './patient-rehabilitation.png'
import patientKneeRecovery from './patient-knee-recovery.png'

export const MEDICAL_ASSETS = {
  doctorFullBodyAnatomy,
  doctorSpineVisual,
  doctorKneeJoint,
  doctorHipJoint,
  patientRehabilitation,
  patientKneeRecovery,
} as const

export type MedicalAssetKey = keyof typeof MEDICAL_ASSETS
