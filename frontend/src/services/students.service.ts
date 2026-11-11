import { api } from '../api/axios'
import type { ExamCallInfo, GradeHistoryEntry, Student } from '../types/student'
import type { Content } from '../types/content'

export type DojoStudentListItem = {
  id: string
  name: string | null
  email: string | null
  grade?: { id: string; name: string } | null
}

export const getStudentsByDojo = async (dojoId: string) => {
  const res = await api.get(`/dojos/${dojoId}/students`)
  return res.data as DojoStudentListItem[]
}

export type ImportRowInput = { name: string; email: string; rut: string; gradeId: string }

export type ImportRowResult = {
  index: number
  status: 'created' | 'enrolled' | 'already' | 'error'
  message?: string
}

export const importStudents = async (
  dojoId: string,
  body: { rows: ImportRowInput[]; sendInvites: boolean; tutorOk: true },
) => {
  const res = await api.post(`/dojos/${dojoId}/students/import`, body)
  return res.data as { results: ImportRowResult[]; invitesQueued: number }
}

export const getStudentDetail = async (
  dojoId: string,
  studentId: string
): Promise<Student> => {
  const res = await api.get<Student>(`/dojos/${dojoId}/students/${studentId}`)
  return res.data
}

export const toggleContent = async (
  dojoId: string,
  studentId: string,
  contentId: string
) => {
  const res = await api.post(
    `/dojos/${dojoId}/students/${studentId}/contents/toggle`,
    { contentId }
  )
  return res.data
}

export type StudentContentsByDojo = {
  dojoId: string
  dojoName: string
  grade: string
  contents: Content[]
}

export type StudentStatsByDojo = {
  dojoId: string
  dojoName: string
  grade: string
  progress: { completed: number; total: number; percentage: number }
  attendance: { attendedClasses: number; totalClasses: number; percentage: number }
  examCall: ExamCallInfo
  gradeHistory?: GradeHistoryEntry[]
  stripes?: { count: number; max: number }
  nextGrade?: { name: string; requirementsMet: boolean; gaps: string[] } | null
}

export const getMyInfo = async () => {
  const res = await api.get(`/students/me`)
  return res.data
}

export const getMyContents = async (): Promise<StudentContentsByDojo[]> => {
  const res = await api.get<StudentContentsByDojo[]>(`/students/me/contents`)
  return res.data
}

export const completeMyContent = async (contentId: string) => {
  const res = await api.post(`/students/me/contents/${contentId}/complete`)
  return res.data
}

export const getMyStats = async (): Promise<StudentStatsByDojo[]> => {
  const res = await api.get<StudentStatsByDojo[]>(`/students/me/stats`)
  return res.data
}

export type StudentUpcomingEvent = {
  id: string
  dojoId: string
  title: string
  body: string
  date: string
  time: string | null
  place: string | null
  registrationEnabled?: true
}

export type StudentEventsByDojo = {
  dojoId: string
  dojoName: string
  events: StudentUpcomingEvent[]
}

export const getMyUpcomingEvents = async (): Promise<StudentEventsByDojo[]> => {
  const res = await api.get<StudentEventsByDojo[]>(`/students/me/events`)
  return res.data
}


// Contenidos visibles para el estudiante (pero consultado por profesor/instructor)
export type VisibleContentsResponse = {
  dojoId: string
  dojoName: string
  grade: string
  gradeId?: string
  contents: Content[]
}

export const getStudentVisibleContents = async (
  dojoId: string,
  studentId: string,
): Promise<VisibleContentsResponse> => {
  const res = await api.get<VisibleContentsResponse>(
    `/dojos/${dojoId}/students/${studentId}/contents`,
  )
  return res.data
}

// NOTE: getMyVisibleContents era redundante con getMyContents. Usa getMyContents().

export const assignStudentGrade = async (
  dojoId: string,
  studentId: string,
  gradeId: string,
) => {
  const res = await api.patch(
    `/dojos/${dojoId}/students/${studentId}/grade`,
    { gradeId },
  )
  return res.data
}

export type AddStudentInput = {
  accessMode?: "MANAGED" | "SHARED" | "INDEPENDENT";
  birthDate?: string;
  guardian?: {
    name: string;
    email: string;
    relation?: string;
    password?: string;
  };
  name: string;
  email: string;
  rut: string;
  password?: string;
  gradeId: string;
};

export const setStudentRut = async (
  dojoId: string,
  studentId: string,
  rut: string,
): Promise<{ rut: string }> => {
  const res = await api.patch(`/dojos/${dojoId}/students/${studentId}/rut`, { rut })
  return res.data
}

export const addStudentToDojo = async (
  dojoId: string,
  data: AddStudentInput,
): Promise<{ id: string; email: string; invitation: 'sent' | 'failed' | null }> => {
  const res = await api.post(`/dojos/${dojoId}/students`, data)
  return res.data
}

export const sendStudentPasswordLink = async (
  dojoId: string,
  studentId: string,
): Promise<{ ok: true; kind: 'invite' | 'reset'; email: string }> => {
  const res = await api.post(`/dojos/${dojoId}/students/${studentId}/password-link`)
  return res.data
}

export const callStudentToExam = async (
  dojoId: string,
  studentId: string,
  data?: { targetGradeId?: string; notes?: string },
) => {
  const res = await api.post(`/dojos/${dojoId}/students/${studentId}/exam-call`, data ?? {})
  return res.data
}

export const cancelStudentExamCall = async (dojoId: string, studentId: string) => {
  const res = await api.delete(`/dojos/${dojoId}/students/${studentId}/exam-call`)
  return res.data
}
