// Marketing and guide content for the programmatic landing pages. Plain data, reviewed by hand.

export type Audience = { slug: string; title: string; h1: string; who: string; pitch: string; categories: string[]; keywords: string[]; bullets: string[] };

export const AUDIENCES: Audience[] = [
  { slug: 'builders', title: 'Planning leads for builders in Ireland', h1: 'Find building work before your competitors do',
    who: 'builders and main contractors', categories: ['new-homes', 'extensions', 'housing-developments'], keywords: ['extension', 'dwelling', 'house'],
    pitch: 'Every new house, extension and renovation lodged with an Irish council lands in your inbox the morning it is published. Contact the homeowner or their architect while they are still choosing a builder.',
    bullets: ['New one-off houses and extensions in the counties you cover', 'Filter by size: residential units or floor area', 'Track decisions: a grant is the moment work becomes real', 'Export leads to CSV for your CRM or mail merge'] },
  { slug: 'architects', title: 'Planning application alerts for architects and engineers', h1: 'Know every scheme lodged in your area',
    who: 'architects, engineers and planning consultants', categories: ['housing-developments', 'commercial', 'protected-structures', 'change-of-use'], keywords: [],
    pitch: 'Watch competitor activity, spot further-information requests and appeals, and follow precedent decisions in the councils where you practise.',
    bullets: ['Daily digest per council and development type', 'Further information, decision and appeal updates on applications you track', 'Search the national record by keyword', 'Precedent research: what gets granted and refused, and how long it takes'] },
  { slug: 'solar-installers', title: 'Solar PV and heat pump leads from planning applications', h1: 'Leads for solar PV, battery and heat pump installers',
    who: 'solar PV, battery and heat-pump installers', categories: ['renewable-energy', 'new-homes', 'agricultural'], keywords: ['solar*', 'photovoltaic', 'heat pump', 'battery'],
    pitch: 'New homes need BER-compliant renewables, farms are adding rooftop solar, and commercial roofs are going PV. Get the planning applications that mention them, every morning.',
    bullets: ['Keyword alerts: "solar", "photovoltaic", "heat pump", "battery storage"', 'Farm buildings and commercial roofs, filtered by county', 'New one-off houses — every one needs a renewable energy source', 'Radius alerts around your base'] },
  { slug: 'suppliers', title: 'Leads for kitchen, window, door and flooring suppliers', h1: 'Reach homeowners while they are planning the build',
    who: 'kitchen, window, door, flooring and stove suppliers', categories: ['new-homes', 'extensions'], keywords: [],
    pitch: 'A planning application is the earliest public signal that a household is about to spend. Reach them months before they shop around.',
    bullets: ['New homes and extensions within your delivery radius', 'Weekly or daily digests', 'CSV export for direct mail campaigns', 'Grant decisions so you time your approach'] },
  { slug: 'agricultural-contractors', title: 'Farm building planning applications in Ireland', h1: 'Every slatted shed, milking parlour and farm building',
    who: 'agricultural contractors and steel-frame suppliers', categories: ['agricultural'], keywords: ['slatted', 'milking parlour', 'cattle shed', 'silage'],
    pitch: 'Farm developments are lodged every day across rural Ireland. Get them by county the morning they are published.',
    bullets: ['Agricultural applications by county', 'Keyword filters for slatted units, parlours, silage pits', 'Radius alerts around your yard', 'CSV export'] },
  { slug: 'estate-agents', title: 'Planning application alerts for estate agents and investors', h1: 'See what is being built, sold and changed near you',
    who: 'estate agents, auctioneers and property investors', categories: ['housing-developments', 'change-of-use', 'commercial'], keywords: [],
    pitch: 'New schemes, changes of use and commercial developments shape every local market. Know about them first.',
    bullets: ['Housing developments by minimum number of units', 'Changes of use and commercial schemes', 'Decision tracking', 'Area alerts by radius'] },
  { slug: 'homeowners', title: 'Get alerts for planning applications near your home', h1: 'Know what is planned next door',
    who: 'homeowners and residents', categories: [], keywords: [],
    pitch: 'You usually have only five weeks to comment on a planning application near you. Get an email when one is lodged, with the estimated deadline for observations.',
    bullets: ['Free alert for one area', 'Radius alerts around your home', 'Track an application and get told when the decision is made', 'Estimated observation deadlines on every application'] },
];

export type Guide = { slug: string; title: string; description: string; updated: string; body: string };

// Guide bodies are simple HTML authored here (no user input). Keep claims factual and cite official sources.
export const GUIDES: Guide[] = [
  {
    slug: 'how-to-object-to-a-planning-application',
    title: 'How to object to planning permission in Ireland',
    description: 'Who can comment on a planning application, the deadline, the fee and what to include — a plain-English guide with links to the official sources.',
    updated: '2026-12-10',
    body: `
<p>Anyone can make a written <strong>submission or observation</strong> on a planning application to the planning authority (the council) that is deciding it. You do not need to live next door.</p>
<h2>The deadline</h2>
<p>For applications made under the Planning and Development Act 2000, submissions must reach the council <strong>within five weeks beginning on the date the council received the application</strong>. The period between 24 December and 1 January (inclusive) is not counted. Late submissions cannot be considered.</p>
<p>The Planning and Development Act 2024 is being commenced in stages and changes some procedures, including what a submission must contain. <strong>Always confirm the deadline and current requirements on the council's planning file or with the council</strong> — Planwatch shows an estimate on every application to help you plan, not a legal deadline.</p>
<p>Use our <a href="/tools/observation-deadline">observation deadline calculator</a> to estimate the last day.</p>
<h2>The fee</h2>
<p>Councils have charged a fee of <strong>€20</strong> for a submission or observation on a planning application. Check the council's website for the current fee and accepted payment methods.</p>
<h2>What to include</h2>
<ul>
<li>Your name and address (and an email address if you want correspondence by email).</li>
<li>The planning reference number and the address of the development.</li>
<li>The grounds of your submission — the planning reasons you support or object (e.g. overlooking, traffic safety, scale, design, impact on a protected structure). Personal disputes are not planning grounds.</li>
<li>Any declaration the council's current form requires.</li>
</ul>
<h2>After the decision</h2>
<p>If you made a valid submission, you will be notified of the decision and can usually appeal it to <strong>An Coimisiún Pleanála</strong> (formerly An Bord Pleanála) within the statutory appeal period. Check <a href="https://www.pleanala.ie" rel="noopener">pleanala.ie</a> for the current rules and fees.</p>
<h2>Never miss the window</h2>
<p>Most people find out about an application after the deadline has passed. <a href="/register">Create a free Planwatch alert</a> for the area around your home and get an email when something is lodged, with the estimated deadline.</p>
<p class="text-sm">Sources: <a href="https://www.citizensinformation.ie/en/housing/planning-permission/" rel="noopener">Citizens Information — planning permission</a>; your council's planning department. This guide is general information, not legal advice.</p>`,
  },
  {
    slug: 'how-long-does-planning-permission-take-in-ireland',
    title: 'How long does planning permission take in Ireland?',
    description: 'The statutory decision period, further information requests, appeals — and real decision times from the national planning data, by council.',
    updated: '2026-12-10',
    body: `
<p>For a standard application, the council must normally decide within <strong>eight weeks</strong> of receiving it. That clock stops if the council asks for <strong>further information</strong>; it restarts (with a shorter period) once the information is received.</p>
<p>After a decision there is a period during which it can be appealed to An Coimisiún Pleanála. If nobody appeals, the council issues the final grant. An appeal adds months.</p>
<h2>What the data shows</h2>
<p>Every council page on Planwatch shows the <strong>median time from receipt to decision over the last 12 months</strong>, calculated from the Department of Housing's national dataset, plus how many applications were granted and refused. <a href="/planning-applications">Choose your council</a>.</p>
<h2>Speed up your application</h2>
<ul><li>Check the site notice and newspaper notice rules before lodging — invalid applications are returned.</li><li>Answer further-information requests completely.</li><li>Track your application on Planwatch to get an email when the status changes.</li></ul>
<p class="text-sm">General information, not legal advice. Statutory periods are set by the Planning Acts and regulations, which are being updated under the Planning and Development Act 2024.</p>`,
  },
  {
    slug: 'find-planning-applications-near-me',
    title: 'How to find planning applications near you in Ireland',
    description: 'Where to look up planning applications in any Irish county, and how to get alerts automatically.',
    updated: '2026-12-10',
    body: `
<p>Every Irish council publishes its planning applications online, usually through its own planning search. The Department of Housing also publishes a <strong>national planning applications dataset</strong> covering almost every council, which Planwatch uses.</p>
<h2>Three ways to find applications</h2>
<ol>
<li><strong>Browse by council</strong> on Planwatch: <a href="/planning-applications">all 31 planning authorities</a>, updated daily.</li>
<li><strong>Search by keyword or address</strong>: <a href="/search">search the national record</a>.</li>
<li><strong>Get alerts</strong>: set a radius around your home or business and receive an email whenever a new application is lodged.</li>
</ol>
<h2>Look out for site notices</h2>
<p>Applicants must put up a yellow site notice (white for further information in some cases) and publish a newspaper notice. If you see one, the application has usually just been lodged.</p>
<p>Planwatch is independent and not affiliated with any council. The council's own planning file is always the authoritative record.</p>`,
  },
];
