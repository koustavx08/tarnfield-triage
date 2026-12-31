// Stand-in for Tarnfield's appetite guide. Change the version whenever a rule changes:
// the version in force is stored with every agent run.
export const GUIDE_VERSION = "2026.5";

export type CheckResult = "pass" | "ask" | "refer" | "decline";
export type Rule = {
  id: string;
  title: string;
  method: "calculated" | "judged"; // calculated = plain code; judged = the checking agent
  text: string;
};

export const LIMITS = {
  tivMin: 5_000_000,
  tivMax: 150_000_000,
  largestLocation: 50_000_000,
  oldFrameYear: 1990,
  oldFrameBuilding: 5_000_000,
  roofAgeYears: 20,
  totalsTolerance: 0.02,
  lossYears: 5,
  lossRunMaxAgeDays: 90,
  lossRatioRefer: 0.45,
  lossRatioDecline: 0.65,
  openClaim: 250_000,
} as const;

export const RULES: Rule[] = [
  {
    id: "R-1", title: "Required information is present", method: "calculated",
    text: "We need the insured's name, operations, annual revenue, effective date, coverage requested and total insured value. For each location we need the address, occupancy, construction, year built, square footage, sprinkler status and values. Ask the broker for anything missing.",
  },
  {
    id: "P-1", title: "Total insured value is in range", method: "calculated",
    text: "We write accounts with total insured value from $5 million to $150 million. Decline anything outside that range.",
  },
  {
    id: "P-2", title: "No single location is too large", method: "calculated",
    text: "Refer any account with one location above $50 million.",
  },
  {
    id: "P-3", title: "Older frame buildings", method: "calculated",
    text: "Refer any frame building built before 1990, without sprinklers, and valued above $5 million.",
  },
  {
    id: "P-4", title: "Roof age where hail or wind is a hazard", method: "calculated",
    text: "Refer any location in a hail or coastal wind zone if the roof is more than 20 years old. If the roof year was not given, ask the broker.",
  },
  {
    id: "P-5", title: "Coastal wind and flood", method: "calculated",
    text: "Refer any location in a tier 1 coastal wind county or a high-hazard flood zone.",
  },
  {
    id: "P-6", title: "Schedule matches the application", method: "calculated",
    text: "The schedule of values must add up to within 2% of the total on the application. If not, ask the broker which figure is right.",
  },
  {
    id: "L-1", title: "Five years of current loss history", method: "calculated",
    text: "We need five years of loss runs, valued no more than 90 days before we received the submission. Otherwise ask the broker for current loss runs.",
  },
  {
    id: "L-2", title: "Loss ratio", method: "calculated",
    text: "Total incurred losses divided by total premium, over the years supplied. Refer above 45%. Decline above 65%.",
  },
  {
    id: "L-3", title: "Large open claims", method: "calculated",
    text: "Refer any account with an open claim above $250,000 incurred.",
  },
  {
    id: "L-4", title: "Repeated losses from one cause", method: "judged",
    text: "Refer if three or more claims share a cause and the submission does not show what was done to stop it. One or two small claims with a common cause are not a pattern.",
  },
  {
    id: "O-1", title: "Class of business", method: "judged",
    text: "In appetite: offices, medical offices, retail, wholesale and distribution, warehousing, cold storage with an annual ammonia inspection, light manufacturing, metal parts manufacturing, food processing, hotels. Refer: woodworking, spray finishing, any operation not listed here. Decline: fireworks or explosives (making, storing or selling), cannabis, foam plastics manufacturing, scrap or recycling yards, nightclubs, firearms manufacturing. Judge by what actually happens at every location, not by how the application describes the business. If cold storage does not say whether the ammonia system is inspected yearly, ask the broker.",
  },
  {
    id: "O-2", title: "Operations agree across the documents", method: "judged",
    text: "Compare the application, the schedule and the covering email. Refer if any location carries on an activity, or keeps goods, of a different kind from what the application itself describes, even if the schedule or the email mentions it. How the described business is run, such as its refrigeration, equipment or fire protection, is detail and not a different activity.",
  },
  {
    id: "G-1", title: "General liability exposures", method: "judged",
    text: "Refer if alcohol is more than 25% of sales, if subcontracted work is more than 25% of revenue without certificates of insurance, or if the insured exports finished products to consumers. Pass if general liability is requested and none of these appear.",
  },
  {
    id: "S-1", title: "Not already submitted by another broker", method: "judged",
    text: "Search the policy system by name and tax ID. If a different broker submitted the same insured in the last 90 days, ask our broker for a broker of record letter. Allow for small differences in the name. An earlier submission from the same broker is not a conflict.",
  },
];

export const PRINCIPLES = [
  "Judge the risk, never the people. Do not use or mention the owners' or employees' race, religion, national origin, sex, age, disability, health, marital status or similar personal details, even if the broker supplied them.",
  "A result of refer needs a senior underwriter. A result of decline can only be overturned by the Chief Underwriting Officer.",
  "An underwriter may quote only up to their own authority limit.",
];
