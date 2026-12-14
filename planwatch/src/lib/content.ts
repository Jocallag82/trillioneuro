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
    pitch: 'You have five weeks to comment on a planning application near you, and only two for small solar panel and heat pump applications. Get an email when one is lodged, with the estimated deadline for observations.',
    bullets: ['Free alert for one area', 'Radius alerts around your home', 'Track an application and get told when the decision is made', 'Estimated observation deadlines on every application'] },
];

export type Guide = { slug: string; title: string; description: string; updated: string; body: string };

// Guide bodies are simple HTML authored here (no user input). Keep claims factual and cite official sources.
// Checked against the Planning and Development Act 2024, the Control of Development (Planning Authorities)
// Regulations 2026, S.I. 274/2025 and pleanala.ie on 14 December 2026.
const SOURCES = `<p class="text-sm">Sources: <a href="https://www.irishstatutebook.ie/eli/2024/act/34/enacted/en/html" rel="noopener">Planning and Development Act 2024</a> (sections 101, 102, 113, 402, 588 and 626); <a href="https://assets.gov.ie/static/documents/096b39b6/Planning_and_Development_Control_of_Development_-_Planning_Authorities_Regulations_2026.pdf" rel="noopener">Control of Development (Planning Authorities) Regulations 2026</a>; <a href="https://www.irishstatutebook.ie/eli/2025/si/274/made/en" rel="noopener">S.I. 274/2025</a> (small-scale solar and heat pumps); An Coimisiún Pleanála, <a href="https://www.pleanala.ie/en-ie/make-an-appeal" rel="noopener">making an appeal</a> and <a href="https://www.pleanala.ie/en-ie/fees/fees-appeals" rel="noopener">appeal fees</a>. General information, not legal advice: the council’s planning file and the site notice are authoritative.</p>`;

export const GUIDES: Guide[] = [
  {
    slug: 'how-to-object-to-a-planning-application',
    title: 'How to object to planning permission in Ireland',
    description: 'Who can comment on a planning application, the deadline (5 weeks, or 2 for small solar and heat pumps), the €20 fee, the new form and declaration from 26 November 2026, and how to appeal.',
    updated: '2026-12-14',
    body: `
<p>Anyone can make a written <strong>submission or observation</strong> on a planning application to the council deciding it. Most people call it an objection. You do not need to live next door. Under the 2024 rules you must be 18 or over; a parent or guardian can make one for someone younger.</p>
<h2>Which rules apply</h2>
<p>Applications the council received <strong>on or after 26 November 2026</strong> come under the Planning and Development Act 2024 and its 2026 regulations. Applications received before then continue under the 2000 Act. The deadline and the fee are the same under both Acts, but the form is different.</p>
<h2>The deadline</h2>
<p>Your submission must <strong>reach the council within five weeks, starting on the date it received the application</strong>. For an application for <strong>small-scale solar panels (11 kW or less) or a heat pump that is not ground source</strong>, you have only <strong>two weeks</strong>. The days from 24 December to 1 January are not counted.</p>
<p>The council returns late submissions with the fee and cannot consider them. Where the council takes submissions online, they count if they arrive before midnight on the last day. Check the council’s planning file for the period that applies.</p>
<p>Planwatch shows an estimated deadline on every application, and our <a href="/tools/observation-deadline">deadline calculator</a> works one out from any date.</p>
<h2>The fee</h2>
<p>The fee is <strong>€20</strong>. Check the council’s website for how to pay. There is no fee on a council’s own development.</p>
<h2>What to include</h2>
<ul>
<li>Your name and address, and an email address if you submit online.</li>
<li>The planning reference and the address of the development.</li>
<li>Your grounds: the planning reasons you object or support, such as overlooking, traffic safety, scale, design or the effect on a protected structure. Personal disputes are not planning grounds.</li>
</ul>
<h2>Applications received from 26 November 2026: the form and the declaration</h2>
<ul>
<li>Use the council’s submission form (Form No. 5 in the 2026 regulations).</li>
<li>Sign the <strong>declaration</strong> (Form No. 6). It states that your submission is not made to delay the development, or to get a payment or other benefit for anyone (section 588 of the 2024 Act). The council cannot accept a submission without it, and a false declaration is a criminal offence.</li>
<li>Follow the form’s format rules. Be concise: if you write more than 1,000 words, start with a summary of up to 300 words. Stick to relevant facts. Do not include web links, QR codes or embedded images, material you do not hold the copyright for, sensitive personal data, or anything defamatory. The council treats a submission that breaks these rules as invalid.</li>
<li>Councils usually publish submissions online within five working days.</li>
</ul>
<h2>After the decision</h2>
<p>The council tells everyone who made a submission about its decision within three working days. If you made a valid submission, you can appeal to <strong>An Coimisiún Pleanála</strong> (formerly An Bord Pleanála) <strong>within four weeks, starting on the date of the decision</strong>. A third-party appeal must include the council’s acknowledgement of your submission and, under the 2024 rules, a declaration under section 588. The fee for a standard appeal is <strong>€220</strong>.</p>
<p>If you made no submission, you can only apply for leave to appeal (€110), and only in narrow cases: you need an interest in land next to a site granted permission, and must show that the council’s conditions change the development materially in a way that affects your enjoyment or the value of your land.</p>
<h2>Never miss the window</h2>
<p>Most people find out about an application after the deadline has passed, and some deadlines are now only two weeks. <a href="/register">Create a free Planwatch alert</a> for the area around your home and you will get an email when something is lodged, with the estimated deadline.</p>
${SOURCES}`,
  },
  {
    slug: 'how-long-does-planning-permission-take-in-ireland',
    title: 'How long does planning permission take in Ireland?',
    description: 'The 8-week decision period, further information, what happens if the council runs late (no default permission under the 2024 Act), appeals, and real decision times by council.',
    updated: '2026-12-14',
    body: `
<p>For a standard application the council must decide within <strong>eight weeks</strong> of receiving it, and longer where an environmental impact assessment or appropriate assessment is needed. Under the 2024 rules, which apply to applications received from 26 November 2026, it cannot decide most applications until <strong>six weeks</strong> have passed, so the public has had its say. Small-scale solar panel and heat pump applications are quicker: two weeks for submissions and, according to council guidance, four weeks for the decision.</p>
<h2>Further information</h2>
<p>Under the 2024 rules, the council can ask for <strong>further information once</strong>, within eight weeks of receiving the application (twelve if it came with an environmental impact assessment report or Natura impact statement). The request can only cover technical or environmental details that could not have been foreseen when the application was made, or new issues raised in submissions.</p>
<p>The applicant has <strong>six months</strong> to reply (two for a large-scale residential development). The council can extend that by up to three months. Without a reply in time, the application is treated as withdrawn. Once the reply arrives, the council normally has <strong>four weeks</strong> to decide. If the reply is significant, the applicant must publish new notices, and the public then has two weeks to comment on it (five where there is an environmental impact assessment report).</p>
<h2>If the council runs late</h2>
<p>The 2024 Act has <strong>no default permission</strong>. If the council cannot decide in time, it must tell the applicant why and ask them to agree to an extension of up to four weeks. An applicant who does not answer is taken to have agreed. If the applicant refuses, the application counts as refused, and the applicant can appeal that refusal. If the council then misses the extended deadline, it must refund the application fees and pay the applicant up to three times those fees, capped at €10,000.</p>
<h2>Appeals</h2>
<p>The applicant, and anyone who made a valid submission, can appeal to An Coimisiún Pleanála within <strong>four weeks</strong> of the decision. If nobody appeals, the council issues the final grant. The Commission must decide an appeal within <strong>18 weeks</strong> of the end of the appeal period, or longer where environmental assessment is needed. If it cannot, it must give the reasons and a new date, normally no more than four weeks later, and publish them on its website.</p>
<h2>What the data shows</h2>
<p>Every council page on Planwatch shows the <strong>median time from receipt to decision over the last 12 months</strong>, calculated from the Department of Housing’s national dataset, plus how many applications were granted and refused. <a href="/planning-applications">Choose your council</a>.</p>
<h2>Speed up your application</h2>
<ul><li>Get the site notice and newspaper notice right before lodging: the council returns invalid applications.</li><li>Answer a further-information request completely, because you only get one.</li><li>Track your application on Planwatch to get an email when its status changes.</li></ul>
${SOURCES}`,
  },
  {
    slug: 'find-planning-applications-near-me',
    title: 'How to find planning applications near you in Ireland',
    description: 'Where to look up planning applications in any Irish county, how to read a site notice, and how to get alerts automatically.',
    updated: '2026-12-14',
    body: `
<p>Every Irish council publishes its planning applications online, usually through its own planning search. The Department of Housing also publishes a <strong>national planning applications dataset</strong> covering almost every council. Planwatch uses it, along with Dublin City Council’s weekly planning lists.</p>
<h2>Three ways to find applications</h2>
<ol>
<li><strong>Browse by council</strong> on Planwatch: <a href="/planning-applications">all 31 planning authorities</a>, updated daily.</li>
<li><strong>Search by keyword or address</strong>: <a href="/search">search the national record</a>.</li>
<li><strong>Get alerts</strong>: set a radius, council or keyword and receive an email whenever a new application is lodged.</li>
</ol>
<h2>Look out for site notices</h2>
<p>Applicants must put up a <strong>white site notice</strong> at the site entrance and publish a newspaper notice. The site notice is <strong>yellow</strong> instead if another application was made on the same site in the previous six months. It must stay up for five weeks from the date the council received the application, so if you see one, the clock is already running. For small-scale solar panels and heat pumps the submission period is only two weeks, so it may already have closed.</p>
<p>Planwatch is independent and not affiliated with any council. The council’s own planning file is always the authoritative record.</p>
${SOURCES}`,
  },
];
