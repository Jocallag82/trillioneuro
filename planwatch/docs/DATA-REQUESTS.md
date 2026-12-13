# Data requests: Cork City and Dublin City

Two big councils are not fully in the national dataset:

| Council | National dataset | What Planwatch does now |
|---|---|---|
| Dublin City | Records stop on 30 July 2026 | Reads the council's statutory weekly lists from dublincity.ie (`src/lib/dcc-weekly.ts`). They have no map coordinates, so radius alerts miss these rows. |
| Cork City | Records stop on 4 November 2025 | Nothing current. Weekly lists on corkcity.ie stop at the week ending 20 Feb 2026. Newer applications are only in the council's Agile "Citizens Portal", which Planwatch must not scrape. Pages show the stale-data notice. |

Cork City and Dublin City both moved to new planning systems; Cork's switch was on 26 November 2025, three weeks after its national records stop. Each fix below is an email. They cost nothing and each one improves coverage. Send them from the operator's own address, sign with the operator's legal name, and log the date sent and the reply here.

## 1. Department of Housing: restore both councils in the national dataset (send first)

The data owner of the [national planning applications dataset](https://data.gov.ie/dataset/national-planning-applications) is **opendata@housing.gov.ie**. Getting both councils back into that one feed is the best result: it brings map coordinates, standard fields, and no extra code.

> **Subject:** National Planning Applications dataset: Dublin City and Cork City records stopped
>
> Hello,
>
> We re-use the National Planning Applications dataset (ArcGIS FeatureServer "IrishPlanningApplications", CC BY 4.0) in a planning-alert service.
>
> Two planning authorities appear to have stopped reporting to it:
> - **Dublin City Council**: the newest received date is 30 July 2026.
> - **Cork City Council**: the newest received date is 4 November 2025. Cork moved to a new planning system on 26 November 2025.
>
> All other authorities are current. Could you tell us whether these two authorities will resume reporting, and roughly when? Is there an interim source the Department recommends for them?
>
> Thank you,
> [Name], [Company], [email]

## 2. Cork City Council: re-use request for the weekly planning lists

**To:** foi@corkcity.ie, the council's address for re-use requests (Freedom of Information Officer, Corporate and External Affairs, City Hall, Anglesea Street, Cork). **Cc:** planning@corkcity.ie.

The council's [re-use policy](https://www.corkcity.ie/en/council-services/public-info/re-use-of-public-sector-information/) already lets anyone re-use what it posts online "free of charge without application". So the simplest outcome is for the council to start posting the lists again. The request has to say plainly that it is a request to re-use public sector information.

> **Subject:** Request for re-use of public sector information: weekly planning lists
>
> Dear Freedom of Information Officer,
>
> This is a request for the re-use of public sector information under the European Union (Open Data and Re-use of Public Sector Information) Regulations 2021 (S.I. No. 376 of 2021).
>
> Until the week ending 20 February 2026, the council published its weekly planning lists at corkcity.ie (applications received, invalid applications, further information received, decisions). Please make the same information available from 21 February 2026 onwards, and on a continuing weekly basis. One of the following would suit us, in order of preference:
>
> 1. Resume publishing the weekly lists on corkcity.ie. Under the council's policy these would then be re-usable without application.
> 2. A machine-readable export (CSV or Excel) of applications received, further information received, decisions and appeals. The fields we need are: application number, application type, date received, development address, description of development, decision and decision date, and appeal status.
> 3. The lists in their previous Word or PDF format, sent to us each week.
>
> We do not need applicants' names or any other personal data, and would prefer that they are left out. We will re-use the information under the CC BY 4.0 licence, with attribution to Cork City Council.
>
> Could the council also tell us whether it plans to resume reporting to the Department of Housing's National Planning Applications dataset? That would make this request unnecessary.
>
> Yours sincerely,
> [Name], [Company], [postal address], [email]

The council has to reply within 20 working days. For an extensive or complex request it can extend that by another 20 working days, and it must tell you if it does. Any charge is limited to the marginal cost of providing the data. If the reply is CSV or Excel, adding a parser beside `src/lib/dcc-weekly.ts` is about a day's work. If the council resumes Word or PDF lists, the Dublin City reader is the template.

## 3. Dublin City Council: coordinates for the weekly lists (optional)

Send this one only if the Department's answer to email 1 does not restore Dublin City. Without coordinates, radius alerts and "nearby applications" miss Dublin City rows from the weekly lists. Dublin City Council's re-use requests have to say plainly that they are re-use requests; its [terms](https://www.dublincity.ie/using-dublincityie/terms-conditions) apply the national PSI licence (CC BY 4.0).

> **Subject:** Request for re-use of public sector information: planning application locations
>
> This is a request for the re-use of public sector information under S.I. No. 376 of 2021. We re-use the council's weekly planning lists (CC BY 4.0). Could the council provide the location of each application in them (ITM or WGS84 coordinates, or the site Eircode)? This could go into the lists themselves or into a weekly CSV. No personal data is needed.

## Log

| Date sent | To | Reply | Outcome |
|---|---|---|---|
| | | | |
