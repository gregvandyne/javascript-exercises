// Who may use the teaching tools, and the Teacher plan's own tool rule. Two rules:
//
// freeToolAccess(u, on): the free teaching tools, Figures and the Manipulatives (docs/decisions.md "Manipulatives and
// Figures free for every teacher (29 Nov)", the owner's decision of 29 Nov 2026, which replaces "Figures and the
// Manipulatives: Teacher plan only" of 22 Nov). Used by services/figures.js canMake / roleOf and
// services/manipulatives.js canHost / roleOf (and so by everything they gate), and by the pages that show these two
// tools (the Teaching tools menu, the Hub's tool panels, the tools on My desk, the /teachers cards):
//   - the tool's own switch is off (FIGURES=0, MANIPULATIVES=0): nobody, the platform admin included;
//   - never a guest, a banned account, a grown-up (family) account, or anyone who is not school staff (students and
//     kids never make or host; they still do the work their teacher assigns and join the rooms their teacher hosts);
//   - every school staff member and the platform admin: always, with no Teacher plan or trial, whether paid plans are on
//     or off. A teacher account that has not made or joined a school yet is not staff: the tools' pages send it to the
//     sign-up's school step (routes/figures.js toSchoolStep).
//
// toolAccess(u, on): a Teacher plan tool: Oomba, the teaching companion (services/companion-settings.js companionFor),
// and the free tools' own AI drafting (services/manipulatives.js canDraft, "Draft with AI"; services/figures.js canDraft,
// the one-shot worksheet and test drafts; the owner, 29 Nov 2026: the tools' AI drafts stay a Teacher plan feature).
// Making boards, worksheets and tests by hand stays free. Unchanged since 22 Nov:
//   - never the people above; the platform admin, and school staff on the tester list (MANIPULATIVES_USERS): always;
//   - while paid plans are on for everyone (billing on and BILLING_PUBLIC=1), school staff with the Teacher plan
//     (services/teacher-plan.js teacherPlan: their own plan or a grant, a 14-day trial included, or a school's teacher
//     seat). Staff without it get 'plan';
//   - while paid plans are off (no billing, a test key not open to the public, or only the preview cookie): the tester
//     list alone, as before billing, so nothing changes until the Teacher plan can be bought by everyone.
// The Hub (services/homeroom.js canUse) and Oomba's read of class results (services/proof-ai.js) keep their own Teacher
// plan rules.
import { config } from '../config.js';
import { isGrownup } from '../auth.js';
import * as S from './schools.js';
import { billingOn } from './stripe.js';
import { teacherPlan } from './teacher-plan.js';

/** Where someone's library is (docs/decisions.md "Teaching tools holds Build and My library"): Teaching tools' My library
 *  for school staff, Build for everyone else, with the same query (qs: 'type=boards', 'folder=<id>', 'view=oomba'...). */
export async function libraryHref(u, qs = '') {
  const q = /(^|&)(view|folder)=/.test(qs) ? qs : qs ? `view=library&${qs}` : '';
  return (await S.isSchoolStaff(u)) ? `/tools?${q || 'view=library'}` : `/build${q ? `?${q}` : ''}`;
}
/** Are paid plans on for everyone (not only behind the preview cookie)? The same for every request and every job. */
export const plansOn = () => billingOn() && !!config.billingPublic;
/** On the tester list (MANIPULATIVES_USERS)? */
export const isTester = u => !!u && config.manipulativesUsers.includes(String(u.username || '').toLowerCase());
/** The free teaching tools (Figures, the Manipulatives) for this account, behind a tool's switch (on): 'yes' (school
 *  staff and the platform admin) or null (the normal 404). Never 'plan': these tools need no plan. */
export async function freeToolAccess(u, on = true) {
  if (!on || !u || u.is_guest || u.banned || isGrownup(u)) return null;
  return S.isPlatformAdmin(u) || (await S.isSchoolStaff(u)) ? 'yes' : null;
}
/** Where a staff member without a Teacher plan tool goes to get it: /plans while paid plans are on for everyone, else ''
 *  (no page to send them to: the button only says it is part of the Teacher plan). null when they have it. */
export const planLink = async (u, on = true) => ((await toolAccess(u, on)) === 'yes' ? null : plansOn() ? '/plans' : '');
/**
 * A Teacher plan tool (Oomba, the tools' AI drafting) for this account, behind a switch (on): 'yes' (may use it), 'plan' (school staff without
 * the Teacher plan, while plans are on) or null (the normal 404).
 */
export async function toolAccess(u, on = true) {
  if (!on || !u || u.is_guest || u.banned || isGrownup(u)) return null;
  if (S.isPlatformAdmin(u)) return 'yes';
  if (!(await S.isSchoolStaff(u))) return null;
  if (isTester(u)) return 'yes';
  if (!plansOn()) return null;
  return (await teacherPlan(u.id)).entitled ? 'yes' : 'plan';
}
