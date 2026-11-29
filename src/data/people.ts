import { routes } from '../routes';

/** Synthetic personas from the design. Used by the top bar's "View home as" menu. */
export const people = [
  { menuLabel: 'Neeraj · Marketing manager', home: routes.homeManager },
  { menuLabel: 'Mauli · Campaigns and data', home: routes.homeCampaign },
  { menuLabel: 'Sanket · Content and search', home: routes.homeContent },
  { menuLabel: 'Seller · Sales and accounts', home: routes.homeSeller },
  { menuLabel: 'Leadership · CEO, CDO, CTO', home: routes.homeLeadership },
];
