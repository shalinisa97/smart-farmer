import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import AppLayout from './layouts/AppLayout';
import ProtectedRoute from './components/app/ProtectedRoute';

import Home from './pages/Home';
import About from './pages/About';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import FarmProfile from './pages/FarmProfile';
import CropSelection from './pages/CropSelection';
import GuideList, { GuideDetail } from './pages/Guide';
import Weather from './pages/Weather';
import Threats from './pages/Threats';
import TrackingList, { TrackingDetail } from './pages/Tracking';
import Market from './pages/Market';
import Compare from './pages/Compare';
import ProfitCalculator from './pages/ProfitCalculator';
import Chat from './pages/Chat';
import Notifications from './pages/Notifications';
import Profile from './pages/Profile';
import NotFound from './pages/NotFound';

/** Old guide addresses coming from the assistant (/cultivation-guide?crop=…) land on /guide. */
function CultivationGuideAlias() {
  const location = useLocation();
  const params = useParams();
  const rest = params['*'] ? `/${params['*']}` : '';
  return <Navigate to={`/guide${rest}${location.search}${location.hash}`} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        {/* Public pages */}
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Signed-in farmer pages */}
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/farm-profile" element={<FarmProfile />} />
          <Route path="/crop-selection" element={<CropSelection />} />
          <Route path="/guide" element={<GuideList />} />
          <Route path="/guide/:id" element={<GuideDetail />} />
          <Route path="/weather" element={<Weather />} />
          <Route path="/threats" element={<Threats />} />
          <Route path="/tracking" element={<TrackingList />} />
          <Route path="/tracking/:id" element={<TrackingDetail />} />
          <Route path="/market" element={<Market />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/profit-calculator" element={<ProfitCalculator />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/profile" element={<Profile />} />
        </Route>

        {/* Assistant / legacy links */}
        <Route path="/cultivation-guide/*" element={<CultivationGuideAlias />} />

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
