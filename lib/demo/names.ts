/**
 * Demo names. The design mockups use names that may belong to real companies or to team members; every screen and
 * the demo dataset use these fictional replacements instead (CLAUDE.md: never real client names in this public repo).
 * Order matters: longer names first.
 */
export const DEMO_NAME_MAP: [string, string][] = [
  ['FinEdge Corp', 'Okapi Lending'], ['finedge.com', 'okapilending.example'], ['FinEdge', 'Okapi'],
  ['Halcyon Payments', 'Quillfeather Payments'], ['Halcyon', 'Quillfeather'],
  ['Northgate Logistics', 'Larkspur Logistics'], ['Northgate', 'Larkspur'],
  ['Vantage Freight', 'Tamarind Freight'], ['Brightline PropTech', 'Marigold PropTech'], ['Brightline', 'Marigold'],
  ['Meridian Credit Union', 'Bluebell Credit Union'], ['Meridian', 'Bluebell'],
  ['Tidewater Retail', 'Saltmarsh Retail'], ['Tidewater', 'Saltmarsh'],
  ['Kestrel Media', 'Fernhill Media'], ['Kestrel', 'Fernhill'],
  ['Larchmont Bank', 'Willowmere Bank'], ['Larchmont', 'Willowmere'],
  ['Kingsley Freight', 'Ashgrove Freight'], ['Pine Ridge Logistics', 'Cobalt Ridge Logistics'],
  ['Linden Bank', 'Juniper Bank'], ['Quarry Insurance', 'Thistle Insurance'], ['Pixelcraft Studio', 'Paperkite Studio'], ['Pixelcraft', 'Paperkite'],
  ['Priya Raman', 'Nora Quinn'], ['Neha Kapoor', 'Ana Silva'], ['Tom Becker', 'Sam Reyes'], ['Ravi Menon', 'Leo Park'],
  ['Priya', 'Nora'], ['Neeraj', 'Maya'], ['Mauli', 'Arjun'], ['Sanket', 'Sara'], ['Aftab', 'Elena'], ['Rohan', 'Ravi'], ['Govind', 'Kiran'],
];

export function demoNames(s: string) {
  let out = s;
  for (const [from, to] of DEMO_NAME_MAP) out = out.split(from).join(to);
  return out;
}
