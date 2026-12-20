import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ClientFlow, PublicStart } from './client/ClientFlow'
import { OfferPage } from './client/OfferPage'
import { CatalogEditor } from './staff/Catalog'
import { Developers } from './staff/Developers'
import { Inquiries } from './staff/Inquiries'
import { InquiryDetail } from './staff/InquiryDetail'
import { StaffLayout } from './staff/Layout'
import { Login, ResetPassword } from './staff/Login'
import { LegalPage } from './client/LegalPage'
import { Onboarding } from './staff/Onboarding'
import { SessionProvider } from './staff/session'
import { Settings } from './staff/Settings'
import { Setup } from './staff/Setup'
import { Rules } from './staff/Rules'
import { ClientDetail, Clients } from './staff/Clients'
import { Pipeline } from './staff/Pipeline'
import { Billing } from './staff/Billing'
import { Team } from './staff/Team'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/app" replace />} />
        <Route path="/app/*" element={<SessionProvider><StaffRoutes /></SessionProvider>} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route path="/:slug" element={<PublicStart />} />
        <Route path="/:slug/i/:token" element={<ClientFlow />} />
        <Route path="/:slug/o/:token" element={<OfferPage />} />
      </Routes>
    </BrowserRouter>
  )
}

function StaffRoutes() {
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route path="signup" element={<Login />} />
      <Route path="reset-password" element={<ResetPassword />} />
      <Route element={<StaffLayout />}>
        <Route index element={<Inquiries />} />
        <Route path="onboarding" element={<Onboarding />} />
        <Route path="inquiries/:id" element={<InquiryDetail />} />
        <Route path="setup" element={<Setup />} />
        <Route path="catalog" element={<CatalogEditor />} />
        <Route path="rules" element={<Rules />} />
        <Route path="links" element={<Navigate to="/app/clients?tab=links" replace />} />
        <Route path="clients" element={<Clients />} />
        <Route path="clients/:id" element={<ClientDetail />} />
        <Route path="pipeline" element={<Pipeline />} />
        <Route path="billing" element={<Billing />} />
        <Route path="team" element={<Team />} />
        <Route path="developers" element={<Developers />} />
        <Route path="settings" element={<Settings />} />
      </Route>
    </Routes>
  )
}
