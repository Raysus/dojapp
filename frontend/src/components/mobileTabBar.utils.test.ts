import { describe, expect, it } from 'vitest';
import { getTabsForRole, shouldHideTabBar } from '../components/mobileTabBar.utils';

describe('mobileTabBar.utils', () => {
  it('returns student tabs', () => {
    expect(getTabsForRole('STUDENT').map(tab => tab.label)).toEqual([
      'Inicio',
      'Material',
      'Examen',
      'Firmas',
      'Cuenta',
    ]);
  });

  it('returns professor tabs including attendance', () => {
    expect(getTabsForRole('PROFESSOR').map(tab => tab.label)).toEqual([
      'Escuelas',
      'Asistencia',
      'Cuenta',
    ]);
  });

  it('gives guardians their family page', () => {
    expect(getTabsForRole('GUARDIAN').map(tab => tab.to)).toEqual(['/familia', '/account']);
  });

  it('hides tab bar on content detail routes', () => {
    expect(shouldHideTabBar('/dojos/abc/contents/123')).toBe(true);
    expect(shouldHideTabBar('/dojos/abc/exams')).toBe(true);
    expect(shouldHideTabBar('/dojos/abc/finance')).toBe(true);
    expect(shouldHideTabBar('/student')).toBe(false);
    expect(shouldHideTabBar('/dojos/abc/attendance', '?tatami=1')).toBe(true);
    expect(shouldHideTabBar('/dojos/abc/attendance')).toBe(false);
  });

  it('opens material and exam from the student hash', () => {
    const [home, material, exam, firmas] = getTabsForRole('STUDENT');
    expect(home.match?.('/student', '')).toBe(true);
    expect(home.match?.('/student', '#material')).toBe(false);
    expect(material.match?.('/student', '#material')).toBe(true);
    expect(exam.match?.('/student', '#examen')).toBe(true);
    expect(firmas.match?.('/student/autorizaciones')).toBe(true);
  });

  it('marks dojos tab active for selected dojo route', () => {
    const dojosTab = getTabsForRole('PROFESSOR')[0];
    expect(dojosTab.match?.('/professor/dojos/abc')).toBe(true);
    expect(dojosTab.match?.('/professor')).toBe(true);
  });

  it('marks attendance route active for nested dojo attendance', () => {
    const attendanceTab = getTabsForRole('PROFESSOR')[1];
    expect(attendanceTab.match?.('/dojos/abc/attendance')).toBe(true);
  });
});
