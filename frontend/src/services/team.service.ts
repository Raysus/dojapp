import { api } from '../api/axios'

export type TeamMember = {
  id: string
  name: string
  email: string
  role: 'PROFESSOR' | 'INSTRUCTOR'
  signedIn: boolean
}

export const listTeam = async (dojoId: string): Promise<TeamMember[]> => {
  const res = await api.get(`/dojos/${dojoId}/team`)
  return res.data
}

export const addInstructor = async (
  dojoId: string,
  input: { name: string; email: string },
): Promise<{ id: string; invitation: 'sent' | 'failed' | 'existing' }> => {
  const res = await api.post(`/dojos/${dojoId}/team`, input)
  return res.data
}

export const resendInstructorInvite = async (dojoId: string, userId: string): Promise<{ email: string }> => {
  const res = await api.post(`/dojos/${dojoId}/team/${userId}/invite`)
  return res.data
}

export const removeInstructor = async (dojoId: string, userId: string) => {
  await api.delete(`/dojos/${dojoId}/team/${userId}`)
}
