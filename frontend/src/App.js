import "@/App.css";
import { BrowserRouter, Routes, Route, Outlet } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import ErrorBoundary from "@/components/ErrorBoundary";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import MobileBottomNav from "@/components/MobileBottomNav";
import AIChatFAB from "@/components/AIChatFAB";
import CurrentAffairsFAB from "@/components/CurrentAffairsFAB";

import Home from "@/pages/Home";
import Dashboard from "@/pages/Dashboard";
import Search from "@/pages/Search";
import ClassDetail from "@/pages/ClassDetail";
import Chapter from "@/pages/Chapter";
import LiveClasses from "@/pages/LiveClasses";
import LivePlayer from "@/pages/LivePlayer";
import Batches from "@/pages/Batches";
import BatchDetail from "@/pages/BatchDetail";
import VideoClasses from "@/pages/VideoClasses";
import VideoSubjects from "@/pages/VideoSubjects";
import VideoChapters from "@/pages/VideoChapters";
import VideoLecture from "@/pages/VideoLecture";
import Shorts from "@/pages/Shorts";
import Enroll from "@/pages/Enroll";
import Teachers from "@/pages/Teachers";
import Portal from "@/pages/Portal";
import PortalBatch from "@/pages/PortalBatch";
import PortalTest from "@/pages/PortalTest";
import TestsHub from "@/pages/TestsHub";
import TestPaperRunner from "@/pages/TestPaperRunner";
import Admin from "@/pages/Admin";
import Profile from "@/pages/Profile";
import TeacherPanel from "@/pages/TeacherPanel";
import TeacherProfile from "@/pages/TeacherProfile";
import BoardViewer from "@/pages/BoardViewer";
import LiveClassroom from "@/pages/LiveClassroom";
import {
  PrivacyPolicy,
  TermsOfService,
  RefundPolicy,
  ContactPage,
  DeleteAccountPage,
} from "@/pages/LegalPages";

function Layout() {
  return (
    <>
      <Header />
      <main className="min-h-[65vh]"><Outlet /></main>
      <Footer />
      <AIChatFAB />
      <CurrentAffairsFAB />
      <MobileBottomNav />
    </>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <div className="App">
        <BrowserRouter>
          <Routes>
            {/* Dedicated full-screen workspaces without student header/footer/FABs */}
            <Route path="/teacher" element={<TeacherPanel />} />
            <Route path="/teacher/*" element={<TeacherPanel />} />
            <Route path="/board/:docId" element={<BoardViewer />} />
            <Route path="/live-room/:batchId/:classId" element={<LiveClassroom />} />

            <Route element={<Layout />}>
              <Route path="/" element={<Home />} />
              <Route path="/search" element={<Search />} />
              <Route path="/class/:classId" element={<ClassDetail />} />
              <Route path="/chapter/:chapterId" element={<Chapter />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/live" element={<LiveClasses />} />
              <Route path="/live/:classId" element={<LivePlayer />} />
              <Route path="/batches" element={<Batches />} />
              <Route path="/batches/:classLevel" element={<Batches />} />
              <Route path="/batch/:batchId" element={<BatchDetail />} />
              <Route path="/videos" element={<VideoClasses />} />
              <Route path="/videos/:classId" element={<VideoSubjects />} />
              <Route path="/videos/:classId/:subjectId" element={<VideoChapters />} />
              <Route path="/video-lecture/:chapterId" element={<VideoLecture />} />
              <Route path="/shorts" element={<Shorts />} />
              <Route path="/enroll/:batchId" element={<Enroll />} />
              <Route path="/teachers" element={<Teachers />} />
              <Route path="/teachers/:id" element={<TeacherProfile />} />
              <Route path="/portal" element={<Portal />} />
              <Route path="/portal/test/:testId" element={<PortalTest />} />
              <Route path="/portal/:batchId" element={<PortalBatch />} />
              <Route path="/tests" element={<TestsHub />} />
              <Route path="/tests/:testId" element={<TestPaperRunner />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="/privacy-policy" element={<PrivacyPolicy />} />
              <Route path="/terms" element={<TermsOfService />} />
              <Route path="/refund-policy" element={<RefundPolicy />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/delete-account" element={<DeleteAccountPage />} />
              <Route path="*" element={<Home />} />
            </Route>
          </Routes>
          <Toaster position="top-right" richColors />
        </BrowserRouter>
      </div>
    </ErrorBoundary>
  );
}

export default App;
