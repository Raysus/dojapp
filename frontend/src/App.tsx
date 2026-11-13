import { lazy, Suspense } from 'react';
const SchoolSetupPage = lazy(() => import('./pages/SchoolSetupPage'));
const DelegatedManagementPage = lazy(() => import('./pages/DelegatedManagementPage'));
const AcademicAccessPage = lazy(() => import('./pages/AcademicAccessPage'));
const SchoolManagementPage = lazy(() => import('./pages/SchoolManagementPage'));
import { Routes, Route, Navigate } from 'react-router-dom';
import RoleGuard from './guards/RoleGuard';
import AuthGuard from './guards/AuthGuard';
import Layout from './components/Layout';
import Home from './pages/Home';
import Login from './pages/Login';
import PlansPage from './pages/PlansPage';
import SignupPage from './pages/SignupPage';
import HelpPage from './pages/HelpPage';
import SupportPage from './pages/SupportPage';
import BrandPage from './pages/BrandPage';
import LoadingCard from './components/ui/LoadingCard';
import PrivacyNotice from './components/PrivacyNotice';
import ScreenErrorBoundary from './components/ScreenErrorBoundary';

const ResourcesPage = lazy(() => import('./pages/ResourcesPage'));
const GlobalSearchPage = lazy(() => import('./pages/GlobalSearchPage'));
const SchoolReportsPage = lazy(() => import('./pages/SchoolReportsPage'));
const HistorialImportPage = lazy(() => import('./pages/HistorialImportPage'));
const BankReconciliationPage = lazy(() => import('./pages/BankReconciliationPage'));
const FunctionsPage = lazy(() => import('./pages/FunctionsPage'));
const SchoolFunctionsPage = lazy(() => import('./pages/SchoolFunctionsPage'));
const FunctionReviewPage = lazy(() => import('./pages/FunctionReviewPage'));
const FunctionCalendarPage = lazy(() => import('./pages/FunctionCalendarPage'));
const JudgeWorkspacePage = lazy(() => import('./pages/JudgeWorkspacePage'));
const SurveyInboxPage = lazy(() => import('./pages/SurveyInboxPage'));
const TournamentScreenPage = lazy(() => import('./pages/TournamentScreenPage'));
const ProfessorDashboard = lazy(() => import('./components/ProfessorDashboard'));
const StudentDashboard = lazy(() => import('./components/StudentDashboard'));
const StudentDetail = lazy(() => import('./pages/StudentDetail'));
const Unauthorized = lazy(() => import('./pages/Unauthorized'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const EnrollmentPage = lazy(() => import('./pages/EnrollmentPage'));
const EnrollmentVerifyPage = lazy(() => import('./pages/EnrollmentVerifyPage'));
const EnrollmentConversionPage = lazy(() => import('./pages/EnrollmentConversionPage'));
const RenewalSeasonsPage = lazy(() => import('./pages/RenewalSeasonsPage'));
const ScheduledReportsPage = lazy(() => import('./pages/ScheduledReportsPage'));
const ClassIncidentsPage = lazy(() => import('./pages/ClassIncidentsPage'));
const SchoolDayPage = lazy(() => import('./pages/SchoolDayPage'));
const ClassPassesPage = lazy(() => import('./pages/ClassPassesPage'));
const EventRegistrationPage = lazy(() => import('./pages/EventRegistrationPage'));
const ManageEventRegistrationPage = lazy(() => import('./pages/ManageEventRegistrationPage'));
const DojoEnrollments = lazy(() => import('./pages/DojoEnrollments'));
const ContentViewer = lazy(() => import('./pages/ContentViewer'));
const DojoStats = lazy(() => import('./pages/DojoStats'));
const DojoAttendance = lazy(() => import('./pages/DojoAttendance'));
const TheoryDraftPage = lazy(() => import('./pages/TheoryDraftPage'));
const DojoExamBoard = lazy(() => import('./pages/DojoExamBoard'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const ProfessorAttendanceHub = lazy(() => import('./pages/ProfessorAttendanceHub'));
const DojoFinance = lazy(() => import('./pages/DojoFinance'));
const DojoFees = lazy(() => import('./pages/DojoFees'));
const DojoSchoolPage = lazy(() => import('./pages/DojoSchoolPage'));
const DojoTeamPage = lazy(() => import('./pages/DojoTeamPage'));
const DojoImportStudents = lazy(() => import('./pages/DojoImportStudents'));
const DojoPlanPage = lazy(() => import('./pages/DojoPlanPage'));
const FeePaymentReturnPage = lazy(() => import('./pages/FeePaymentReturnPage'));
const SchoolPublicPage = lazy(() => import('./pages/SchoolPublicPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const TermsPage = lazy(() => import('./pages/TermsPage'));
const CookiesPage = lazy(() => import('./pages/CookiesPage'));
const ProcessorAgreementPage = lazy(() => import('./pages/ProcessorAgreementPage'));
const ConsentsTermsPage = lazy(() => import('./pages/ConsentsTermsPage'));
const StudentConsentsPage = lazy(() => import('./pages/StudentConsentsPage'));
const DojoConsents = lazy(() => import('./pages/DojoConsents'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'));
const InstallAppPage = lazy(() => import('./pages/InstallAppPage'));
const MarcadoresPage = lazy(() => import('./pages/MarcadoresPage'));
const DojoSchedule = lazy(() => import('./pages/DojoSchedule'));
const DojoFollowUps = lazy(() => import('./pages/DojoFollowUps'));
const DojoActivity = lazy(() => import('./pages/DojoActivity'));
const DojoGradeRules = lazy(() => import('./pages/DojoGradeRules'));
const DojoTournaments = lazy(() => import('./pages/DojoTournaments'));
const DojoTournament = lazy(() => import('./pages/DojoTournament'));
const DojoBudo = lazy(() => import('./pages/DojoBudo'));
const DojoLessonPlans = lazy(() => import('./pages/DojoLessonPlans'));
const SyncCenterPage = lazy(() => import('./pages/SyncCenterPage'));
const ClassRequestsPage = lazy(() => import('./pages/ClassRequestsPage'));
const FamilyPage = lazy(() => import('./pages/FamilyPage'));
const DiplomaPage = lazy(() => import('./pages/DiplomaPage'));

function LazyPage({ children }: { children: React.ReactNode }) {
  return (
    <ScreenErrorBoundary>
      <Suspense fallback={<LoadingCard message="Cargando…" />}>{children}</Suspense>
    </ScreenErrorBoundary>
  );
}

export default function App() {
  return (
    <ScreenErrorBoundary>
      <PrivacyNotice />
      <Routes>
      <Route path="/torneo/pantalla/:token" element={<LazyPage><TournamentScreenPage /></LazyPage>} />
      <Route path="/eventos/:eventId/inscripcion" element={<LazyPage><EventRegistrationPage /></LazyPage>} />
      <Route path="/login" element={<Login />} />
      <Route
        path="/recuperar"
        element={
          <LazyPage>
            <ForgotPasswordPage />
          </LazyPage>
        }
      />
      <Route
        path="/restablecer"
        element={
          <LazyPage>
            <ResetPasswordPage />
          </LazyPage>
        }
      />
      <Route
        path="/verificar-correo"
        element={
          <LazyPage>
            <VerifyEmailPage />
          </LazyPage>
        }
      />
      <Route
        path="/instalar"
        element={
          <LazyPage>
            <InstallAppPage />
          </LazyPage>
        }
      />
      <Route
        path="/marcadores"
        element={
          <LazyPage>
            <MarcadoresPage />
          </LazyPage>
        }
      />
      <Route path="/e/:slug/inscripcion" element={<LazyPage><EnrollmentPage /></LazyPage>} />
      <Route path="/inscripcion/verificar" element={<LazyPage><EnrollmentVerifyPage /></LazyPage>} />
      <Route
        path="/e/:slug"
        element={
          <LazyPage>
            <SchoolPublicPage />
          </LazyPage>
        }
      />
      <Route
        path="/diploma/:code"
        element={
          <LazyPage>
            <DiplomaPage />
          </LazyPage>
        }
      />
      <Route path="/" element={<Home />} />
      <Route path="/planes" element={<PlansPage />} />
      <Route path="/crear-escuela" element={<SignupPage />} />
      <Route path="/ayuda" element={<HelpPage />} />
      <Route path="/ayuda/:guide" element={<HelpPage />} />
      <Route path="/soporte" element={<SupportPage />} />
      <Route path="/marca" element={<BrandPage />} />
      <Route
        path="/privacy"
        element={
          <LazyPage>
            <PrivacyPage />
          </LazyPage>
        }
      />
      <Route
        path="/privacidad"
        element={
          <LazyPage>
            <PrivacyPage />
          </LazyPage>
        }
      />
      <Route
        path="/terminos"
        element={
          <LazyPage>
            <TermsPage />
          </LazyPage>
        }
      />
      <Route
        path="/cookies"
        element={
          <LazyPage>
            <CookiesPage />
          </LazyPage>
        }
      />
      <Route
        path="/acuerdo-dojo"
        element={
          <LazyPage>
            <ProcessorAgreementPage />
          </LazyPage>
        }
      />
      <Route
        path="/autorizaciones"
        element={
          <LazyPage>
            <ConsentsTermsPage />
          </LazyPage>
        }
      />

      <Route element={<Layout />}>
        <Route path="/dojos/:dojoId/configuracion" element={<AuthGuard><RoleGuard role="PROFESSOR"><LazyPage><SchoolSetupPage /></LazyPage></RoleGuard></AuthGuard>} />
        <Route path="/dojos/:dojoId/espacios" element={<AuthGuard><LazyPage><ResourcesPage /></LazyPage></AuthGuard>} />
        <Route path="/buscar" element={<AuthGuard><LazyPage><GlobalSearchPage /></LazyPage></AuthGuard>} />
        <Route path="/dojos/:dojoId/reportes" element={<AuthGuard><LazyPage><SchoolReportsPage /></LazyPage></AuthGuard>} />
        <Route path="/dojos/:dojoId/historial/importar" element={<AuthGuard><LazyPage><HistorialImportPage /></LazyPage></AuthGuard>} />
        <Route path="/dojos/:dojoId/conciliacion-bancaria" element={<AuthGuard><LazyPage><BankReconciliationPage /></LazyPage></AuthGuard>} />
        <Route path="/gestion-delegada" element={<AuthGuard><LazyPage><DelegatedManagementPage /></LazyPage></AuthGuard>} />
        <Route path="/academico" element={<AuthGuard><LazyPage><AcademicAccessPage /></LazyPage></AuthGuard>} />
        <Route path="/funciones" element={<AuthGuard><LazyPage><FunctionsPage /></LazyPage></AuthGuard>} />
        <Route path="/dojos/:dojoId/funciones" element={<AuthGuard><LazyPage><SchoolFunctionsPage /></LazyPage></AuthGuard>} />
        <Route path="/funciones/escuelas/:dojoId/revision" element={<AuthGuard><LazyPage><FunctionReviewPage /></LazyPage></AuthGuard>} />
        <Route path="/funciones/escuelas/:dojoId/calendario" element={<AuthGuard><LazyPage><FunctionCalendarPage /></LazyPage></AuthGuard>} />
        <Route path="/funciones/escuelas/:dojoId/torneos/:tournamentId" element={<AuthGuard><LazyPage><JudgeWorkspacePage /></LazyPage></AuthGuard>} />
        <Route path="/encuestas" element={<AuthGuard><LazyPage><SurveyInboxPage /></LazyPage></AuthGuard>} />
        <Route path="/sincronizacion" element={<AuthGuard><LazyPage><SyncCenterPage /></LazyPage></AuthGuard>} />
        <Route path="/avisos" element={<AuthGuard><LazyPage><ClassRequestsPage /></LazyPage></AuthGuard>} />
        <Route
          path="/admin"
          element={
            <AuthGuard>
              <RoleGuard role="ADMIN">
                <LazyPage>
                  <AdminDashboard />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/professor"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <ProfessorDashboard />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/professor/dojos/:dojoId"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <ProfessorDashboard />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/professor/dojos/:dojoId/:section"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <ProfessorDashboard />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/professor/attendance"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <ProfessorAttendanceHub />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/students/:studentId"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <StudentDetail />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/student"
          element={
            <AuthGuard>
              <RoleGuard role="STUDENT">
                <LazyPage>
                  <StudentDashboard />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/student/:section"
          element={
            <AuthGuard>
              <RoleGuard role="STUDENT">
                <LazyPage>
                  <StudentDashboard />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/student/autorizaciones"
          element={
            <AuthGuard>
              <RoleGuard role="STUDENT">
                <LazyPage>
                  <StudentConsentsPage />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/pago-mensualidad"
          element={
            <AuthGuard>
              <LazyPage>
                <FeePaymentReturnPage />
              </LazyPage>
            </AuthGuard>
          }
        />

        <Route path="/familia/hijos/:studentId/dojos/:dojoId/contents/:contentId" element={<AuthGuard><RoleGuard role={['GUARDIAN', 'STUDENT', 'PROFESSOR']}><LazyPage><ContentViewer /></LazyPage></RoleGuard></AuthGuard>} />
        <Route path="/dojos/:dojoId/gestion/:tool" element={<AuthGuard><RoleGuard role="PROFESSOR"><LazyPage><SchoolManagementPage /></LazyPage></RoleGuard></AuthGuard>} />
        <Route path="/dojos/:dojoId/inscripciones" element={<AuthGuard><RoleGuard role="PROFESSOR"><LazyPage><DojoEnrollments /></LazyPage></RoleGuard></AuthGuard>} />
        <Route path="/dojos/:dojoId/inscripciones/conversion" element={<AuthGuard><RoleGuard role="PROFESSOR"><LazyPage><EnrollmentConversionPage /></LazyPage></RoleGuard></AuthGuard>} />
        <Route path="/dojos/:dojoId/inscripciones/renovacion" element={<AuthGuard><RoleGuard role="PROFESSOR"><LazyPage><RenewalSeasonsPage /></LazyPage></RoleGuard></AuthGuard>} />
        <Route path="/dojos/:dojoId/cierre-jornada" element={<AuthGuard><RoleGuard role="PROFESSOR"><LazyPage><SchoolDayPage /></LazyPage></RoleGuard></AuthGuard>} />
        <Route path="/dojos/:dojoId/informes-programados" element={<AuthGuard><RoleGuard role="PROFESSOR"><LazyPage><ScheduledReportsPage /></LazyPage></RoleGuard></AuthGuard>} />
        <Route path="/dojos/:dojoId/incidentes-clase" element={<AuthGuard><RoleGuard role="PROFESSOR"><LazyPage><ClassIncidentsPage /></LazyPage></RoleGuard></AuthGuard>} />
        <Route path="/dojos/:dojoId/pases" element={<AuthGuard><RoleGuard role="PROFESSOR"><LazyPage><ClassPassesPage /></LazyPage></RoleGuard></AuthGuard>} />
        <Route path="/dojos/:dojoId/eventos/:eventId/inscripciones" element={<AuthGuard><RoleGuard role="PROFESSOR"><LazyPage><ManageEventRegistrationPage /></LazyPage></RoleGuard></AuthGuard>} />
        <Route
          path="/familia"
          element={
            <AuthGuard>
              <RoleGuard role={['GUARDIAN', 'STUDENT', 'PROFESSOR']}>
                <LazyPage>
                  <FamilyPage />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/account"
          element={
            <AuthGuard>
              <LazyPage>
                <AccountPage />
              </LazyPage>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/contents/:contentId"
          element={
            <AuthGuard>
              <LazyPage>
                <ContentViewer />
              </LazyPage>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/stats"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoStats />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/attendance"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoAttendance />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/horario"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoSchedule />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/seguimiento"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoFollowUps />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/actividad"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoActivity />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/grados"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoGradeRules />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/torneos"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoTournaments />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/torneos/:tournamentId"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoTournament />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/libreta"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoBudo />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/planes-de-clase"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoLessonPlans />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/evaluacion"
          element={<AuthGuard><LazyPage><TheoryDraftPage /></LazyPage></AuthGuard>}
        />
        <Route
          path="/dojos/:dojoId/exams"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoExamBoard />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/consents"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoConsents />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/finance"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoFinance />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/mensualidades"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoFees />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/equipo"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoTeamPage />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />
        <Route
          path="/dojos/:dojoId/importar-alumnos"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoImportStudents />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />
        <Route
          path="/dojos/:dojoId/pagina"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoSchoolPage />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/dojos/:dojoId/plan"
          element={
            <AuthGuard>
              <RoleGuard role="PROFESSOR">
                <LazyPage>
                  <DojoPlanPage />
                </LazyPage>
              </RoleGuard>
            </AuthGuard>
          }
        />

        <Route
          path="/unauthorized"
          element={
            <LazyPage>
              <Unauthorized />
            </LazyPage>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </ScreenErrorBoundary>
  );
}
