import { Navigate, Route, Routes } from 'react-router-dom';
import { HomeCampaign } from './pages/HomeCampaign';
import { HomeContent } from './pages/HomeContent';
import { HomeLeadership } from './pages/HomeLeadership';
import { HomeManager } from './pages/HomeManager';
import { HomeSeller } from './pages/HomeSeller';
import { Inbox } from './pages/Inbox';
import { Placeholder } from './pages/Placeholder';
import { Start } from './pages/Start';
import { routes } from './routes';

export default function App() {
  return (
    <Routes>
      <Route path={routes.start} element={<Start />} />
      <Route path={routes.homeManager} element={<HomeManager />} />
      <Route path={routes.homeCampaign} element={<HomeCampaign />} />
      <Route path={routes.homeContent} element={<HomeContent />} />
      <Route path={routes.homeSeller} element={<HomeSeller />} />
      <Route path={routes.homeLeadership} element={<HomeLeadership />} />
      <Route path={routes.inbox} element={<Inbox />} />

      <Route path={routes.outboundCampaigns} element={<Placeholder title="Outbound: campaigns" active="outbound" />} />
      <Route path={routes.outboundCampaign} element={<Placeholder title="Outbound: campaign detail" active="outbound" />} />
      <Route path={routes.outboundProspect} element={<Placeholder title="Outbound: prospect search" active="outbound" />} />
      <Route path={routes.inbound} element={<Placeholder title="Inbound" active="inbound" />} />
      <Route path={routes.contentStudio} element={<Placeholder title="Content Studio" active="content" />} />
      <Route path={routes.referrals} element={<Placeholder title="Referrals" active="referrals" />} />
      <Route path={routes.crmAccounts} element={<Placeholder title="CRM: accounts" active="accounts" />} />
      <Route path={routes.crmAccount} element={<Placeholder title="CRM: account record" active="accounts" />} />
      <Route path={routes.crmPipeline} element={<Placeholder title="CRM: deals pipeline" active="deals" />} />
      <Route path={routes.brain} element={<Placeholder title="Brain: offerings and proof" active="brain" />} />
      <Route path={routes.adminIntegrations} element={<Placeholder title="Admin: integrations and guardrails" active="integrations" />} />

      <Route path="*" element={<Navigate to={routes.start} replace />} />
    </Routes>
  );
}
