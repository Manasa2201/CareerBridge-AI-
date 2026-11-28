import { Routes, Route, Navigate } from "react-router-dom";

import Home from "./pages/Home.jsx";
import StudentLogin from "./pages/auth/StudentLogin.jsx";
import StudentRegister from "./pages/auth/StudentRegister.jsx";
import StudentDashboard from "./pages/StudentDashboard.jsx";
import ResumeUpload from "./pages/ResumeUpload.jsx";
import SkillGap from "./pages/SkillGap.jsx";
import JobOpportunities from "./pages/JobOpportunities.jsx";
import LearningRoadmap from "./pages/LearningRoadmap.jsx";
import AssistantChat from "./pages/AssistantChat.jsx";
import StudentChangePassword from "./pages/StudentChangePassword.jsx";
import { RequireStudent } from "./components/StudentLayout.jsx";
import { RequireAdmin } from "./components/AdminLayout.jsx";
import AdminDashboard from "./pages/admin/AdminDashboard.jsx";
import AdminSettings from "./pages/admin/AdminSettings.jsx";
import AdminSetup from "./pages/admin/AdminSetup.jsx";
import AdminUsers from "./pages/admin/AdminUsers.jsx";
import AdminJobs from "./pages/admin/AdminJobs.jsx";
import AdminApplications from "./pages/admin/AdminApplications.jsx";
import AdminStudents from "./pages/admin/AdminStudents.jsx";
import AdminJobSearch from "./pages/admin/AdminJobSearch.jsx";


// It reads the URL and picks the matching page. For / that's Home.
// Public pages: Home, Login, Admin Login and Register. Anyone can open them.
// Protected pages: everything inside <RequireStudent> needs a login,
//  otherwise you're sent to the login page.
// path="*" catches any unknown URL (like /abc) and sends you back to Home.

function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />

      <Route path="/student-login" element={<StudentLogin />} />
      <Route path="/admin-login" element={<StudentLogin defaultRole="admin" />} />
      <Route path="/student-register" element={<StudentRegister />} />
      <Route path="/admin-setup" element={<AdminSetup />} />

      {/* Student pages: only reachable with a valid login session */}
      <Route element={<RequireStudent />}>
        <Route path="/student-dashboard" element={<StudentDashboard />} />
        <Route path="/resume-upload" element={<ResumeUpload />} />
        <Route path="/skill-gap" element={<SkillGap />} />
        <Route path="/jobs" element={<JobOpportunities />} />
        <Route path="/roadmap" element={<LearningRoadmap />} />
        <Route path="/assistant" element={<AssistantChat />} />
        <Route path="/student-change-password" element={<StudentChangePassword />} />
      </Route>

      {/* Admin / placement officer pages: only with a valid admin session */}
      <Route element={<RequireAdmin />}>
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/settings" element={<AdminSettings />} />
        <Route path="/admin/users" element={<AdminUsers />} />
        <Route path="/admin/jobs" element={<AdminJobs />} />
        <Route path="/admin/applications" element={<AdminApplications />} />
        <Route path="/admin/students" element={<AdminStudents />} />
        <Route path="/admin/job-search" element={<AdminJobSearch />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
