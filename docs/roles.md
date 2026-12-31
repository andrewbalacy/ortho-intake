# Roles

Status: requirements for later. Nothing here is built. The simulation has a "Front Desk / Medical Assistant" switch so that both sides of the handoff can be shown. It signs nobody in and protects nothing: anyone who opens the simulation can use either side.

**Front desk captures context. Medical assistant captures history. Provider makes clinical decisions.**

## What each role would be allowed to do

| | Front desk | Medical assistant | Provider |
| --- | --- | --- | --- |
| Find a patient and see who they are | yes | yes | yes |
| See allergies, conditions and past encounters | no | yes | yes |
| Fill in, undo, reset and complete a pre-intake | yes | no | no |
| Reopen a completed pre-intake | until rooming uses it | no | no |
| Leave a note for clinical staff | yes | yes | yes |
| Verify, correct or discard registration answers | no | yes | yes |
| Record and reset today's visit | no | yes | yes |
| Mark a note for clinical staff as reviewed | no | to be decided | yes |
| Change the completed registration entry | nobody | nobody | nobody |

## What has to exist first

1. Sign-in through the organization's own identity system, with each person's role assigned there and not chosen in the application.
2. Permission checks on the server for every read and write. Hiding a button is not a check.
3. The front desk's requests return no clinical data. In the simulation, the front desk page itself asks for only the name and date of birth, but the shared patient list also sends sex, record number and whether an orthopedic term is on file, and the chart is one link away.
4. A record of who entered, verified, corrected, discarded or reviewed what, and when. Today the entry has a time and no person.
5. Storage on a server. Today both parts are kept in one browser tab, so the front desk and the medical assistant have to use the same tab.
6. An alert that really reaches someone, if "Get clinical staff" is ever meant to do more than remind staff to fetch them. Until then the dialog has to go on saying that it alerts nobody.
7. Rules for shared workstations: signing out when idle and changing user quickly.

## Open questions

- Whether a medical assistant may mark a note as reviewed, or only a provider or nurse.
- Whether one person may hold both roles on a short-staffed day.
- How long an unverified pre-intake is kept.
