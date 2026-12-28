import { can, seesApprovals, supportCategoriesFor, type Role } from "./permissions";

// Every administration page this person may open, in groups, each with what it is for.
const all = (role: Role): { title: string; links: [show: boolean, href: string, name: string, what: string][] }[] => [
  { title: "Classes and teaching", links: [
    [can(role, "enrolments.view"), "/admin/classes", "Classes", "Add people, assign lecturers, open or close applications"],
    [can(role, "classrooms.view"), "/admin/classrooms", "Classrooms", "Look inside any class: chat, lessons, files and marks"],
    [can(role, "content.review"), "/admin/content", "New lessons", "Check what lecturers have posted"],
    [can(role, "setup.manage"), "/admin/setup", "Intakes and centres", "Dates to register and places to study"],
    [can(role, "results.review"), "/admin/evaluations", "Evaluations", "What students say about their classes"],
  ] },
  { title: "People", links: [
    [can(role, "users.view"), "/admin/users", "Accounts", "Find anyone and see their role"],
    [seesApprovals(role), "/admin/approvals", "Approvals", "Accept or refuse requests"],
    [supportCategoriesFor(role).length > 0, "/admin/support", "Help desk", "Answer people who ask for help"],
    [can(role, "people.moderate"), "/admin/conduct", "Reported people", "Look into reports about someone"],
    [can(role, "sponsors.manage"), "/admin/sponsors", "Sponsors", "Who pays for which student"],
  ] },
  { title: "Records", links: [
    [can(role, "certificates.view"), "/admin/certificates", "Certificates", "Issue, find and check certificates"],
    [can(role, "records.view") || can(role, "finance.view"), "/admin/reports", "Reports", "Lists to download"],
    [can(role, "finance.view"), "/finance", "Finance", "Payments, balances and refunds"],
    [can(role, "activity.view"), "/admin/activity", "Activity", "Who did what, and when"],
    [can(role, "system.view"), "/admin/system", "System health", "Whether everything is working"],
  ] },
];

export const adminPages = (role: Role) => all(role)
  .map((g) => ({ title: g.title, links: g.links.filter(([show]) => show).map(([, href, name, what]) => ({ href, name, what })) }))
  .filter((g) => g.links.length > 0);
