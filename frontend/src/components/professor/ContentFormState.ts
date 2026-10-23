export const emptyContentForm = {
  title: '',
  type: 'TEXT' as 'PDF' | 'VIDEO' | 'TEXT' | 'LINK',
  url: '',
  body: '',
  gradeId: '',
  scope: 'DOJO' as 'DOJO' | 'ORGANIZATION',
  staffOnly: false,
};
export type ContentForm = typeof emptyContentForm;
