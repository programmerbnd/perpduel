import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { Loading } from './components/Bits';
import { Layout } from './components/Layout';

// One chunk per route. Visitors land on a single page from a Telegram link, so only that page loads.
const HomePage = lazy(() => import('./pages/Home').then((m) => ({ default: m.HomePage })));
const MatchPage = lazy(() => import('./pages/Match').then((m) => ({ default: m.MatchPage })));
const ClansPage = lazy(() => import('./pages/Clans').then((m) => ({ default: m.ClansPage })));
const ClanPage = lazy(() => import('./pages/Clan').then((m) => ({ default: m.ClanPage })));
const ClanNewPage = lazy(() => import('./pages/ClanNew').then((m) => ({ default: m.ClanNewPage })));
const LinkPage = lazy(() => import('./pages/Link').then((m) => ({ default: m.LinkPage })));
const ClaimPage = lazy(() => import('./pages/Claim').then((m) => ({ default: m.ClaimPage })));
const TradeSetupPage = lazy(() => import('./pages/TradeSetup').then((m) => ({ default: m.TradeSetupPage })));
const ProfilePage = lazy(() => import('./pages/Profile').then((m) => ({ default: m.ProfilePage })));
const LadderPage = lazy(() => import('./pages/Ladder').then((m) => ({ default: m.LadderPage })));

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function NotFound() {
  return (
    <div className="page-head">
      <h1>Ghost town</h1>
      <p>Nothing at this address.</p>
      <Link className="btn btn-accent" to="/">
        Back to the lobby
      </Link>
    </div>
  );
}

export function App() {
  return (
    <Layout>
      <ScrollTop />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/m/:id" element={<MatchPage />} />
          <Route path="/clans" element={<ClansPage />} />
          <Route path="/clans/new" element={<ClanNewPage />} />
          <Route path="/clans/:id" element={<ClanPage />} />
          <Route path="/ladder" element={<LadderPage />} />
          <Route path="/p/:address" element={<ProfilePage />} />
          <Route path="/link" element={<LinkPage />} />
          <Route path="/claim" element={<ClaimPage />} />
          <Route path="/trade-setup" element={<TradeSetupPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
