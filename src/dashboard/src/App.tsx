import { Navigate, Route, Routes } from 'react-router-dom';

import StudentsPage from '@/pages/student/students-page';
import StudentsDetailsPage from '@/pages/student/students-details-page';
import TeachersPage from '@/pages/teacher/teachers-page';
import GradePage from '@/pages/grades-page';
import CurriculumsPage from '@/pages/curriculums-page';
import SectionsPage from '@/pages/sections/sections-page';
import ExamsPage from '@/pages/exams/exams-page';
import ExamDetailsPage from '@/pages/exams/exam-details-page';
import TeacherFeedbackPage from '@/pages/teacher-feedback/teacher-feedback-page';
import TeacherFeedbackDetailsPage from '@/pages/teacher-feedback/teacher-feedback-details-page';

import ErrorPage from './pages/error-page';
import SharedLayout from './layout/SharedLayout';
import LoginPage from './pages/login-page';
import AuthLayout from './layout/AuthLayout';
import { AuthProvider } from './providers/auth-provider';
import TeachersDetailsPage from './pages/teacher/teachers-details-page';
import HomePage from './pages/home-page';
import SectionDetailsPage from './pages/sections/section-details-page';

function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
        </Route>

        <Route element={<SharedLayout />}>
          <Route path="/home" element={<HomePage />} />

          <Route path="/students" element={<StudentsPage />} />
          <Route path="/students/:id" element={<StudentsDetailsPage />} />

          <Route path="/teachers" element={<TeachersPage />} />
          <Route path="/teachers/:id" element={<TeachersDetailsPage />} />

          <Route path="/curriculums" element={<CurriculumsPage />} />

          <Route path="/sections" element={<SectionsPage />} />
          <Route path="/sections/:id" element={<SectionDetailsPage />} />

          <Route path="/grades" element={<GradePage />} />
          <Route path="/exams" element={<ExamsPage />} />
          <Route path="/exams/:id" element={<ExamDetailsPage />} />

          <Route path="/teacher-feedback" element={<TeacherFeedbackPage />} />
          <Route
            path="/teacher-feedback/:id"
            element={<TeacherFeedbackDetailsPage />}
          />
        </Route>

        <Route path="/" element={<Navigate to="/login" replace />} />

        <Route path="/" element={<Navigate to="/home" replace />} />

        <Route path="*" element={<ErrorPage />} />
      </Routes>
    </AuthProvider>
  );
}

export default App;
