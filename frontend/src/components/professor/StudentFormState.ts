export const emptyStudentForm = {
  accessMode: 'INDEPENDENT' as 'MANAGED' | 'SHARED' | 'INDEPENDENT',
  birthDate: '',
  guardianName: '',
  guardianEmail: '',
  guardianRelation: '',
  name: '',
  email: '',
  rut: '',
  password: '',
  gradeId: '',
  tutorOk: false,
};
export type StudentForm = typeof emptyStudentForm;
