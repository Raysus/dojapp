import { describe, expect, it } from 'vitest';
import {
  adminSectionFrom,
  getTabsForRole,
  isRootPath,
  parentPathFor,
  shouldHideTabBar,
} from '../components/mobileTabBar.utils';

describe('mobileTabBar.utils', () => {
  it('returns student tabs', () => {
    expect(getTabsForRole('STUDENT').map(tab => tab.label)).toEqual([
      'Inicio',
      'Clases',
      'Progreso',
      'Gestiones',
    ]);
  });

  it('marks only the current student section', () => {
    const tabs = getTabsForRole('STUDENT');
    const active = tabs.filter(tab => tab.match?.('/student/material'));
    expect(active.map(tab => tab.label)).toEqual(['Clases']);
    expect(tabs[0].match?.('/student')).toBe(true);
  });

  it('asks the professor to pick a school before showing school tabs', () => {
    expect(getTabsForRole('PROFESSOR').map(tab => tab.label)).toEqual([
      'Escuelas',
      'Asistencia',
      'Cuenta',
    ]);
  });

  it('gives the professor per-school tabs once a school is open', () => {
    const tabs = getTabsForRole('PROFESSOR', { dojoId: 'abc' });
    expect(tabs.map(tab => tab.label)).toEqual(['Inicio', 'Clases', 'Alumnos', 'Finanzas', 'Más']);
    expect(tabs.map(tab => tab.to)).toEqual([
      '/professor/dojos/abc',
      '/professor/dojos/abc/clases',
      '/professor/dojos/abc/alumnos',
      '/professor/dojos/abc/finanzas',
      '/professor/dojos/abc/herramientas',
    ]);
  });

  it('keeps additional school tools separate from class operations', () => {
    const tools = getTabsForRole('PROFESSOR', { dojoId: 'abc' })[4];
    expect(tools.match?.('/dojos/abc/gestion/mantenimiento')).toBe(true);
    expect(tools.match?.('/dojos/abc/horario')).toBe(false);
    expect(tools.match?.('/professor/dojos/abc/eventos')).toBe(false);
    expect(tools.match?.('/dojos/abc/attendance')).toBe(false);
  });

  it('marks attendance route active for nested dojo attendance', () => {
    const attendanceTab = getTabsForRole('PROFESSOR', { dojoId: 'abc' })[1];
    expect(attendanceTab.match?.('/dojos/abc/attendance')).toBe(true);
  });

  it('groups guardian sections while retaining signatures', () => {
    const tabs = getTabsForRole('GUARDIAN');
    expect(tabs.map(tab => tab.to)).toEqual(['/familia', '/familia?ver=clases', '/familia?ver=progreso', '/familia?ver=pagos']);
    expect(tabs[0].match?.('/familia', '', '')).toBe(true);
    expect(tabs[3].match?.('/familia', '', '?ver=firmas')).toBe(true);
    expect(tabs[0].match?.('/familia', '', '?ver=firmas')).toBe(false);
  });

  it('drives admin tabs from the query string', () => {
    const tabs = getTabsForRole('ADMIN');
    expect(tabs.map(tab => tab.label)).toEqual(['Catálogo', 'Usuarios', 'Planes', 'Monitoreo', 'Cuenta']);
    expect(tabs[1].match?.('/admin', '', '?tab=users')).toBe(true);
    expect(tabs[0].match?.('/admin', '', '?tab=content')).toBe(true);
    expect(adminSectionFrom('?tab=nope')).toBe('catalog');
  });

  it('hides tab bar on content detail routes', () => {
    expect(shouldHideTabBar('/dojos/abc/contents/123')).toBe(true);
    expect(shouldHideTabBar('/dojos/abc/exams')).toBe(true);
    expect(shouldHideTabBar('/dojos/abc/finance')).toBe(true);
    expect(shouldHideTabBar('/student')).toBe(false);
    expect(shouldHideTabBar('/dojos/abc/attendance', '?tatami=1')).toBe(true);
    expect(shouldHideTabBar('/dojos/abc/attendance')).toBe(false);
  });

  it('shows a back button only below the top-level screens', () => {
    expect(isRootPath('STUDENT', '/student/clases')).toBe(true);
    expect(isRootPath('STUDENT', '/student/autorizaciones')).toBe(false);
    expect(isRootPath('PROFESSOR', '/dojos/abc/horario', { dojoId: 'abc' })).toBe(false);
    expect(isRootPath('PROFESSOR', '/professor')).toBe(true);
  });

  it('falls back to the school home when there is no history', () => {
    expect(parentPathFor('PROFESSOR', '/dojos/abc/horario')).toBe(
      '/professor/dojos/abc/clases',
    );
    expect(parentPathFor('PROFESSOR', '/dojos/abc/finance')).toBe(
      '/professor/dojos/abc/finanzas',
    );
    expect(parentPathFor('PROFESSOR', '/dojos/abc/students/s1')).toBe(
      '/professor/dojos/abc/alumnos',
    );
    expect(parentPathFor('PROFESSOR', '/dojos/abc/contents/c1')).toBe(
      '/professor/dojos/abc/clases',
    );
    expect(parentPathFor('PROFESSOR', '/dojos/abc/attendance')).toBe('/professor/dojos/abc/clases');
    expect(parentPathFor('PROFESSOR', '/professor/dojos/abc/herramientas')).toBe(
      '/professor/dojos/abc',
    );
    expect(parentPathFor('PROFESSOR', '/dojos/abc/torneos/t1')).toBe('/dojos/abc/torneos');
    expect(parentPathFor('STUDENT', '/student/autorizaciones')).toBe('/student/gestiones');
  });
});
